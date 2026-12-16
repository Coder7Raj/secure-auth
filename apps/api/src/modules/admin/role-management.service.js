import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { withSerializableTransaction } from "../../lib/serializable-transaction.js";
import { recordAuditEvent } from "../audit/audit-log.service.js";
import {
  assignRoleBodySchema,
  roleIdParamsSchema,
  userIdParamsSchema,
  userRoleParamsSchema,
} from "./schemas/role-management.schema.js";

const actorSchema = z.string().uuid();

function validate(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new AppError("Invalid request data", 400);
  }

  return result.data;
}

async function requireActor(tx, actorUserId) {
  const actor = await tx.user.findUnique({
    where: { id: actorUserId },
    select: {
      status: true,
      roles: {
        select: {
          role: {
            select: {
              name: true,
              permissions: {
                select: {
                  permission: {
                    select: {
                      key: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!actor || actor.status !== "ACTIVE") {
    throw new AppError("Authentication required", 401);
  }

  const roleNames = actor.roles.map(({ role }) => role.name);

  const permissions = new Set(
    actor.roles.flatMap(({ role }) =>
      role.permissions.map(({ permission }) => permission.key),
    ),
  );

  if (!permissions.has("roles:assign:any")) {
    throw new AppError("Insufficient permissions", 403);
  }

  return {
    isSuperAdmin: roleNames.includes("SUPER_ADMIN"),
  };
}

function enforceRoleBoundary(isSuperAdmin, roleName) {
  if (!isSuperAdmin && roleName !== "USER") {
    throw new AppError("Insufficient permissions to manage this role", 403);
  }
}

export async function listRoles() {
  return prisma.role.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      description: true,
      isSystem: true,
      _count: {
        select: { users: true },
      },
    },
  });
}

export async function listPermissions() {
  return prisma.permission.findMany({
    orderBy: { key: "asc" },
    select: {
      id: true,
      key: true,
      description: true,
    },
  });
}

export async function getRoleById(input) {
  const { roleId } = validate(roleIdParamsSchema, input);

  const role = await prisma.role.findUnique({
    where: { id: roleId },
    select: {
      id: true,
      name: true,
      description: true,
      isSystem: true,
      permissions: {
        orderBy: { permission: { key: "asc" } },
        select: {
          permission: {
            select: {
              id: true,
              key: true,
              description: true,
            },
          },
        },
      },
      _count: {
        select: { users: true },
      },
    },
  });

  if (!role) {
    throw new AppError("Role not found", 404);
  }

  return {
    ...role,
    permissions: role.permissions.map(({ permission }) => permission),
  };
}

export async function assignRoleToUser(input) {
  const { userId } = validate(userIdParamsSchema, {
    userId: input.userId,
  });

  const { roleId } = validate(
    assignRoleBodySchema,
    input.body ?? { roleId: input.roleId },
  );

  const actorUserId = actorSchema.parse(input.actorUserId);

  if (actorUserId === userId) {
    throw new AppError("You cannot modify your own role assignments", 403);
  }

  return withSerializableTransaction(
    prisma,
    async (tx) => {
      const { isSuperAdmin } = await requireActor(tx, actorUserId);

      const [targetUser, role] = await Promise.all([
        tx.user.findUnique({
          where: { id: userId },
          select: { id: true, status: true },
        }),
        tx.role.findUnique({
          where: { id: roleId },
          select: {
            id: true,
            name: true,
            isSystem: true,
          },
        }),
      ]);

      if (!targetUser) {
        throw new AppError("User not found", 404);
      }

      if (!role) {
        throw new AppError("Role not found", 404);
      }

      enforceRoleBoundary(isSuperAdmin, role.name);

      if (role.name !== "USER" && targetUser.status !== "ACTIVE") {
        throw new AppError(
          "Privileged roles can only be assigned to active users",
          409,
        );
      }

      const existing = await tx.userRole.findUnique({
        where: {
          userId_roleId: { userId, roleId },
        },
      });

      if (existing) {
        return {
          assigned: false,
          alreadyAssigned: true,
        };
      }

      await tx.userRole.create({
        data: { userId, roleId },
      });

      await recordAuditEvent(
        {
          actorUserId,
          targetUserId: userId,
          action: "USER_ROLE_ASSIGNED",
          resource: "USER_ROLE",
          resourceId: userId,
          metadata: {
            roleId,
            roleName: role.name,
          },
        },
        { db: tx },
      );

      return {
        assigned: true,
        alreadyAssigned: false,
        role: {
          id: role.id,
          name: role.name,
        },
      };
    },
    { isolationLevel: "Serializable" },
  );
}

export async function revokeRoleFromUser(input) {
  const { userId, roleId } = validate(userRoleParamsSchema, {
    userId: input.userId,
    roleId: input.roleId,
  });

  const actorUserId = actorSchema.parse(input.actorUserId);

  if (actorUserId === userId) {
    throw new AppError("You cannot modify your own role assignments", 403);
  }

  return withSerializableTransaction(
    prisma,
    async (tx) => {
      const { isSuperAdmin } = await requireActor(tx, actorUserId);

      const [targetUser, role] = await Promise.all([
        tx.user.findUnique({
          where: { id: userId },
          select: { id: true, status: true },
        }),
        tx.role.findUnique({
          where: { id: roleId },
          select: { id: true, name: true, isSystem: true },
        }),
      ]);

      if (!targetUser) {
        throw new AppError("User not found", 404);
      }

      if (!role) {
        throw new AppError("Role not found", 404);
      }

      enforceRoleBoundary(isSuperAdmin, role.name);

      const assignment = await tx.userRole.findUnique({
        where: {
          userId_roleId: { userId, roleId },
        },
      });

      if (!assignment) {
        return { revoked: false, alreadyRevoked: true };
      }

      if (role.name === "SUPER_ADMIN" && targetUser.status === "ACTIVE") {
        const activeSuperAdminCount = await tx.user.count({
          where: {
            status: "ACTIVE",
            roles: {
              some: {
                role: { name: "SUPER_ADMIN" },
              },
            },
          },
        });

        if (activeSuperAdminCount <= 1) {
          throw new AppError(
            "Cannot revoke the last active SUPER_ADMIN role",
            409,
          );
        }
      }

      await tx.userRole.delete({
        where: {
          userId_roleId: { userId, roleId },
        },
      });

      await recordAuditEvent(
        {
          actorUserId,
          targetUserId: userId,
          action: "USER_ROLE_REVOKED",
          resource: "USER_ROLE",
          resourceId: userId,
          metadata: {
            roleId,
            roleName: role.name,
          },
        },
        { db: tx },
      );

      return {
        revoked: true,
        alreadyRevoked: false,
        role: { id: role.id, name: role.name },
      };
    },
    { isolationLevel: "Serializable" },
  );
}
