import { randomUUID } from "node:crypto";

import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  assignRoleToUser,
  revokeRoleFromUser,
} from "./role-management.service.js";

// Safety guard: never run these integration tests against a non-test database.
const databaseUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : null;

console.log("TEST NODE_ENV:", process.env.NODE_ENV);

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required for role-management integration tests",
  );
}

const parsedDatabaseUrl = new URL(databaseUrl);

if (
  parsedDatabaseUrl.hostname !== "localhost" ||
  parsedDatabaseUrl.port !== "5540" ||
  parsedDatabaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Role-management integration tests may only run against localhost:5540/secure_auth_test",
  );
}

const [{ default: app }, { prisma }, { hashPassword }] = await Promise.all([
  import("../../app.js"),
  import("../../lib/prisma.js"),
  import("../../modules/auth/services/password.service.js"),
]);

const API = "/api/v1";
const CLIENT_ORIGIN = process.env.CLIENT_URL ?? "http://localhost:5173";
const PASSWORD = "Integration-Test-Password-123!";

const createdUserIds = new Set();

let admin;
let superAdmin;
let regularUser;
let targetUser;
let adminCookies;
let superAdminCookies;

async function createTestUser(roleName = "USER", status = "ACTIVE") {
  const role = await prisma.role.findUnique({
    where: { name: roleName },
    select: { id: true },
  });

  if (!role) {
    throw new Error(`Required seeded role not found: ${roleName}`);
  }

  const email = `role-management-test-${randomUUID()}@example.com`;
  const passwordHash = await hashPassword(PASSWORD);

  const user = await prisma.user.create({
    data: {
      email,
      firstName: "Role",
      lastName: "Management Integration Test",
      passwordHash,
      status,
      emailVerifiedAt: new Date(),
      roles: {
        create: {
          roleId: role.id,
        },
      },
    },
    select: {
      id: true,
      email: true,
      status: true,
    },
  });

  createdUserIds.add(user.id);

  return user;
}

async function loginAndGetCookies(user) {
  const uniqueIp = `10.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}`;
  const response = await request(app)
    .post(`${API}/auth/login`)
    .set("Origin", CLIENT_ORIGIN)
    .set("X-Forwarded-For", uniqueIp)
    .send({
      email: user.email,
      password: PASSWORD,
    });

  expect(response.status).toBe(200);

  const setCookies = response.headers["set-cookie"];

  expect(setCookies).toBeDefined();
  expect(setCookies.length).toBeGreaterThan(0);

  return setCookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function authenticateAs(user) {
  return loginAndGetCookies(user);
}

async function cleanupFixtures() {
  const userIds = [...createdUserIds];

  if (userIds.length === 0) return;

  try {
    // Delete login history before deleting users (FK uses ON DELETE SET NULL).
    await prisma.loginAttempt.deleteMany({
      where: {
        email: {
          startsWith: "role-management-test-",
        },
      },
    });

    // Remove audit history belonging to these test users.
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: userIds } },
          { targetUserId: { in: userIds } },
        ],
      },
    });

    // Finally remove the test users.
    await prisma.user.deleteMany({
      where: {
        id: { in: userIds },
      },
    });
  } finally {
    createdUserIds.clear();
  }
}

async function getRoleId(roleName) {
  const role = await prisma.role.findUnique({
    where: { name: roleName },
    select: { id: true },
  });

  if (!role) {
    throw new Error(`Required seeded role not found: ${roleName}`);
  }

  return role.id;
}

async function assignRoleDirectly(userId, roleName) {
  const roleId = await getRoleId(roleName);

  await prisma.userRole.create({
    data: { userId, roleId },
  });

  return roleId;
}

beforeAll(async () => {
  const requiredRoles = await prisma.role.findMany({
    where: {
      name: { in: ["USER", "ADMIN", "SUPER_ADMIN"] },
    },
    select: { name: true },
  });

  const roleNames = new Set(requiredRoles.map((role) => role.name));

  for (const roleName of ["USER", "ADMIN", "SUPER_ADMIN"]) {
    if (!roleNames.has(roleName)) {
      throw new Error(`Missing seeded role: ${roleName}`);
    }
  }

  const requiredPermissions = await prisma.permission.findUnique({
    where: { key: "roles:assign:any" },
    select: { id: true },
  });

  if (!requiredPermissions) {
    throw new Error("Missing seeded permission: roles:assign:any");
  }
});

beforeEach(async () => {
  admin = await createTestUser("ADMIN");
  superAdmin = await createTestUser("SUPER_ADMIN");
  regularUser = await createTestUser("USER");
  targetUser = await createTestUser("USER");

  adminCookies = await authenticateAs(admin);
  superAdminCookies = await authenticateAs(superAdmin);
});

afterEach(async () => {
  await cleanupFixtures();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Role management integration", () => {
  describe("GET /admin/roles", () => {
    it("rejects unauthenticated requests", async () => {
      const response = await request(app).get(`${API}/admin/roles`);

      expect(response.status).toBe(401);
    });

    it("rejects users without roles:read:any", async () => {
      const cookies = await authenticateAs(regularUser);

      const response = await request(app)
        .get(`${API}/admin/roles`)
        .set("Cookie", cookies);

      expect(response.status).toBe(403);
    });

    it("allows an ADMIN to list roles", async () => {
      const response = await request(app)
        .get(`${API}/admin/roles`)
        .set("Cookie", adminCookies);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);

      const roleNames = response.body.data.map((role) => role.name);

      expect(roleNames).toEqual(
        expect.arrayContaining(["USER", "ADMIN", "SUPER_ADMIN"]),
      );
    });
  });

  describe("GET /admin/permissions", () => {
    it("allows an ADMIN to list permissions", async () => {
      const response = await request(app)
        .get(`${API}/admin/permissions`)
        .set("Cookie", adminCookies);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);

      const permissionKeys = response.body.data.map(
        (permission) => permission.key,
      );

      expect(permissionKeys).toContain("roles:assign:any");
      expect(permissionKeys).toContain("roles:read:any");
    });

    it("rejects users without permissions:read:any", async () => {
      const cookies = await authenticateAs(regularUser);

      const response = await request(app)
        .get(`${API}/admin/permissions`)
        .set("Cookie", cookies);

      expect(response.status).toBe(403);
    });
  });

  describe("GET /admin/roles/:roleId", () => {
    it("returns a role and its permissions", async () => {
      const roleId = await getRoleId("USER");

      const response = await request(app)
        .get(`${API}/admin/roles/${roleId}`)
        .set("Cookie", adminCookies);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.id).toBe(roleId);
      expect(response.body.data.name).toBe("USER");
      expect(Array.isArray(response.body.data.permissions)).toBe(true);
    });

    it("rejects an invalid role UUID", async () => {
      const response = await request(app)
        .get(`${API}/admin/roles/not-a-uuid`)
        .set("Cookie", adminCookies);

      expect(response.status).toBe(400);
    });

    it("returns 404 for an unknown role", async () => {
      const response = await request(app)
        .get(`${API}/admin/roles/${randomUUID()}`)
        .set("Cookie", adminCookies);

      expect(response.status).toBe(404);
    });
  });

  describe("POST /admin/users/:userId/roles", () => {
    it("allows ADMIN to assign the USER role", async () => {
      // The fixture already has USER. Remove it to test a real assignment.
      const userRoleId = await getRoleId("USER");

      await prisma.userRole.delete({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId: userRoleId,
          },
        },
      });

      const response = await request(app)
        .post(`${API}/admin/users/${targetUser.id}/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId: userRoleId });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId: userRoleId,
          },
        },
      });

      expect(assignment).not.toBeNull();

      const auditEvent = await prisma.auditLog.findFirst({
        where: {
          actorUserId: admin.id,
          targetUserId: targetUser.id,
          action: "USER_ROLE_ASSIGNED",
          resourceId: targetUser.id,
        },
      });

      expect(auditEvent).not.toBeNull();
      expect(auditEvent.metadata).toMatchObject({
        roleId: userRoleId,
        roleName: "USER",
      });
    });

    it("returns an idempotent result when the role is already assigned", async () => {
      const roleId = await getRoleId("USER");

      const response = await request(app)
        .post(`${API}/admin/users/${targetUser.id}/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      const assignments = await prisma.userRole.count({
        where: {
          userId: targetUser.id,
          roleId,
        },
      });

      expect(assignments).toBe(1);

      const auditEvents = await prisma.auditLog.count({
        where: {
          actorUserId: admin.id,
          targetUserId: targetUser.id,
          action: "USER_ROLE_ASSIGNED",
          resourceId: targetUser.id,
        },
      });

      expect(auditEvents).toBe(0);
    });

    it("prevents ADMIN from assigning the ADMIN role", async () => {
      const roleId = await getRoleId("ADMIN");

      const response = await request(app)
        .post(`${API}/admin/users/${targetUser.id}/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId });

      expect(response.status).toBe(403);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      expect(assignment).toBeNull();
    });

    it("prevents ADMIN from assigning the SUPER_ADMIN role", async () => {
      const roleId = await getRoleId("SUPER_ADMIN");

      const response = await request(app)
        .post(`${API}/admin/users/${targetUser.id}/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId });

      expect(response.status).toBe(403);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      expect(assignment).toBeNull();
    });

    it("allows SUPER_ADMIN to assign a privileged role", async () => {
      const roleId = await getRoleId("ADMIN");

      const response = await request(app)
        .post(`${API}/admin/users/${targetUser.id}/roles`)
        .set("Cookie", superAdminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      expect(assignment).not.toBeNull();

      const auditEvent = await prisma.auditLog.findFirst({
        where: {
          actorUserId: superAdmin.id,
          targetUserId: targetUser.id,
          action: "USER_ROLE_ASSIGNED",
        },
      });

      expect(auditEvent).not.toBeNull();
    });

    it("rejects self-modification of role assignments", async () => {
      const roleId = await getRoleId("USER");

      const response = await request(app)
        .post(`${API}/admin/users/${superAdmin.id}/roles`)
        .set("Cookie", superAdminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId });

      expect(response.status).toBe(403);
    });

    it("rejects an invalid user UUID", async () => {
      const roleId = await getRoleId("USER");

      const response = await request(app)
        .post(`${API}/admin/users/not-a-uuid/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId });

      expect(response.status).toBe(400);
    });

    it("rejects an invalid role UUID", async () => {
      const response = await request(app)
        .post(`${API}/admin/users/${targetUser.id}/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId: "not-a-uuid" });

      expect(response.status).toBe(400);
    });

    it("returns 404 when the target user does not exist", async () => {
      const roleId = await getRoleId("USER");

      const response = await request(app)
        .post(`${API}/admin/users/${randomUUID()}/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId });

      expect(response.status).toBe(404);
    });

    it("returns 404 when the role does not exist", async () => {
      const response = await request(app)
        .post(`${API}/admin/users/${targetUser.id}/roles`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN)
        .send({ roleId: randomUUID() });

      expect(response.status).toBe(404);
    });
  });

  describe("DELETE /admin/users/:userId/roles/:roleId", () => {
    it("allows ADMIN to revoke the USER role", async () => {
      const roleId = await getRoleId("USER");

      const response = await request(app)
        .delete(`${API}/admin/users/${targetUser.id}/roles/${roleId}`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      expect(assignment).toBeNull();

      const auditEvent = await prisma.auditLog.findFirst({
        where: {
          actorUserId: admin.id,
          targetUserId: targetUser.id,
          action: "USER_ROLE_REVOKED",
          resourceId: targetUser.id,
        },
      });

      expect(auditEvent).not.toBeNull();
      expect(auditEvent.metadata).toMatchObject({
        roleId,
        roleName: "USER",
      });
    });

    it("returns an idempotent result when the role is already revoked", async () => {
      const roleId = await getRoleId("USER");

      await prisma.userRole.delete({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      const response = await request(app)
        .delete(`${API}/admin/users/${targetUser.id}/roles/${roleId}`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        revoked: false,
        alreadyRevoked: true,
      });

      const auditEvents = await prisma.auditLog.count({
        where: {
          actorUserId: admin.id,
          targetUserId: targetUser.id,
          action: "USER_ROLE_REVOKED",
        },
      });

      expect(auditEvents).toBe(0);
    });

    it("prevents ADMIN from revoking the ADMIN role", async () => {
      const roleId = await assignRoleDirectly(targetUser.id, "ADMIN");

      const response = await request(app)
        .delete(`${API}/admin/users/${targetUser.id}/roles/${roleId}`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(403);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      expect(assignment).not.toBeNull();
    });

    it("prevents ADMIN from revoking the SUPER_ADMIN role", async () => {
      const roleId = await assignRoleDirectly(targetUser.id, "SUPER_ADMIN");

      const response = await request(app)
        .delete(`${API}/admin/users/${targetUser.id}/roles/${roleId}`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(403);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      expect(assignment).not.toBeNull();
    });

    it("allows SUPER_ADMIN to revoke a privileged role", async () => {
      const roleId = await assignRoleDirectly(targetUser.id, "ADMIN");

      const response = await request(app)
        .delete(`${API}/admin/users/${targetUser.id}/roles/${roleId}`)
        .set("Cookie", superAdminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      expect(assignment).toBeNull();

      const auditEvent = await prisma.auditLog.findFirst({
        where: {
          actorUserId: superAdmin.id,
          targetUserId: targetUser.id,
          action: "USER_ROLE_REVOKED",
        },
      });

      expect(auditEvent).not.toBeNull();
    });

    it("rejects self-modification of role assignments", async () => {
      const roleId = await getRoleId("SUPER_ADMIN");

      const response = await request(app)
        .delete(`${API}/admin/users/${superAdmin.id}/roles/${roleId}`)
        .set("Cookie", superAdminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(403);
    });

    it("rejects invalid UUID parameters", async () => {
      const response = await request(app)
        .delete(`${API}/admin/users/not-a-uuid/roles/not-a-uuid`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(400);
    });

    it("returns 404 when the target user does not exist", async () => {
      const roleId = await getRoleId("USER");

      const response = await request(app)
        .delete(`${API}/admin/users/${randomUUID()}/roles/${roleId}`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(404);
    });

    it("returns 404 when the role does not exist", async () => {
      const response = await request(app)
        .delete(`${API}/admin/users/${targetUser.id}/roles/${randomUUID()}`)
        .set("Cookie", adminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(404);
    });

    it("prevents revoking the last active SUPER_ADMIN role", async () => {
      const superAdminRoleId = await getRoleId("SUPER_ADMIN");

      // Keep the existing superAdmin fixture as the only active SUPER_ADMIN.
      await prisma.user.updateMany({
        where: {
          status: "ACTIVE",
          id: { not: superAdmin.id },
          roles: {
            some: {
              roleId: superAdminRoleId,
            },
          },
        },
        data: {
          status: "SUSPENDED",
        },
      });

      // Attempt to revoke the actor's own role.
      const response = await request(app)
        .delete(`${API}/admin/users/${superAdmin.id}/roles/${superAdminRoleId}`)
        .set("Cookie", superAdminCookies)
        .set("Origin", CLIENT_ORIGIN);

      expect(response.status).toBe(403);

      // Verify the role assignment still exists.
      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: superAdmin.id,
            roleId: superAdminRoleId,
          },
        },
      });

      expect(assignment).not.toBeNull();
    });
  });

  describe("Service-level authorization", () => {
    it("rejects a regular USER calling assignRoleToUser directly", async () => {
      const roleId = await getRoleId("USER");

      await expect(
        assignRoleToUser({
          userId: targetUser.id,
          roleId,
          actorUserId: regularUser.id,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it("rejects a regular USER calling revokeRoleFromUser directly", async () => {
      const roleId = await getRoleId("USER");

      await expect(
        revokeRoleFromUser({
          userId: targetUser.id,
          roleId,
          actorUserId: regularUser.id,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it("allows ADMIN to manage USER roles through the service", async () => {
      const roleId = await getRoleId("USER");

      await prisma.userRole.delete({
        where: {
          userId_roleId: {
            userId: targetUser.id,
            roleId,
          },
        },
      });

      await expect(
        assignRoleToUser({
          userId: targetUser.id,
          roleId,
          actorUserId: admin.id,
        }),
      ).resolves.toMatchObject({
        assigned: true,
      });
    });

    it("still prevents ADMIN from assigning privileged roles directly", async () => {
      const roleId = await getRoleId("ADMIN");

      await expect(
        assignRoleToUser({
          userId: targetUser.id,
          roleId,
          actorUserId: admin.id,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it("rejects role changes by an inactive actor", async () => {
      const inactiveAdmin = await createTestUser("ADMIN", "SUSPENDED");
      const roleId = await getRoleId("USER");

      await expect(
        assignRoleToUser({
          userId: targetUser.id,
          roleId,
          actorUserId: inactiveAdmin.id,
        }),
      ).rejects.toMatchObject({
        statusCode: 401,
      });

      await expect(
        revokeRoleFromUser({
          userId: targetUser.id,
          roleId,
          actorUserId: inactiveAdmin.id,
        }),
      ).rejects.toMatchObject({
        statusCode: 401,
      });
    });

    it("prevents assigning privileged roles to inactive users", async () => {
      const suspendedTarget = await createTestUser("USER", "SUSPENDED");
      const adminRoleId = await getRoleId("ADMIN");

      await expect(
        assignRoleToUser({
          userId: suspendedTarget.id,
          roleId: adminRoleId,
          actorUserId: superAdmin.id,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
      });

      const assignment = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: suspendedTarget.id,
            roleId: adminRoleId,
          },
        },
      });

      expect(assignment).toBeNull();
    });
  });
});
