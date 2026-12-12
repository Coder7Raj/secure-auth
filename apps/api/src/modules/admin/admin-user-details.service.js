import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";

const userIdSchema = z.string().uuid();

export async function getUserDetails(userId) {
  const parsedUserId = userIdSchema.safeParse(userId);

  if (!parsedUserId.success) {
    throw new AppError("Invalid user ID", 400);
  }

  const now = new Date();

  const user = await prisma.user.findUnique({
    where: {
      id: parsedUserId.data,
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      status: true,
      emailVerifiedAt: true,
      passwordChangedAt: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,

      roles: {
        select: {
          assignedAt: true,
          role: {
            select: {
              id: true,
              name: true,
              description: true,
              permissions: {
                select: {
                  permission: {
                    select: {
                      key: true,
                      description: true,
                    },
                  },
                },
              },
            },
          },
        },
      },

      sessions: {
        where: {
          revokedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        orderBy: {
          lastSeenAt: "desc",
        },
        take: 10,
        select: {
          id: true,
          ipAddress: true,
          userAgent: true,
          deviceName: true,
          createdAt: true,
          lastSeenAt: true,
          expiresAt: true,
        },
      },

      loginAttempts: {
        orderBy: {
          attemptedAt: "desc",
        },
        take: 10,
        select: {
          id: true,
          ipAddress: true,
          userAgent: true,
          success: true,
          failureReason: true,
          attemptedAt: true,
        },
      },

      auditLogsAsTarget: {
        orderBy: {
          createdAt: "desc",
        },
        take: 10,
        select: {
          id: true,
          action: true,
          resource: true,
          resourceId: true,
          ipAddress: true,
          createdAt: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError("User not found", 404);
  }

  const roles = user.roles.map(({ assignedAt, role }) => ({
    id: role.id,
    name: role.name,
    description: role.description,
    assignedAt,
    permissions: role.permissions.map(({ permission }) => ({
      key: permission.key,
      description: permission.description,
    })),
  }));

  return {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      passwordChangedAt: user.passwordChangedAt,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      roles,
    },
    activeSessions: user.sessions,
    recentLoginAttempts: user.loginAttempts,
    recentAuditLogs: user.auditLogsAsTarget,
  };
}
