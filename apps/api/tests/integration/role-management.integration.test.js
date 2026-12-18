import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Protect the dedicated integration-test database.
const databaseUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : null;

if (
  !databaseUrl ||
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.port !== "5540" ||
  databaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Integration tests require secure_auth_test on localhost:5540",
  );
}
// Import database-dependent modules after the guard.
const { default: app } = await import("../../src/app.js");
const { prisma } = await import("../../../src/lib/prisma.js");
const { hashPassword } =
  await import("../../src/modules/auth/services/password.service.js");

const PREFIX = "rbac-http-test-";
const PASSWORD = "StrongPassword123!";

describe("Admin RBAC integration", () => {
  const createdEmails = [];
  let userRole;
  let adminRole;
  let userPermission;
  let adminPermission;

  beforeAll(async () => {
    await prisma.$connect();

    [userRole, adminRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({
        where: { name: "USER" },
      }),
      prisma.role.findUniqueOrThrow({
        where: { name: "ADMIN" },
      }),
    ]);

    userPermission = await prisma.permission.findUniqueOrThrow({
      where: { key: "roles:read:any" },
    });

    adminPermission = await prisma.permission.findUniqueOrThrow({
      where: { key: "roles:assign:any" },
    });
  });

  afterAll(async () => {
    try {
      const users = await prisma.user.findMany({
        where: {
          email: {
            startsWith: PREFIX,
          },
        },
        select: {
          id: true,
        },
      });

      const userIds = users.map((user) => user.id);

      await prisma.loginAttempt.deleteMany({
        where: {
          email: {
            startsWith: PREFIX,
          },
        },
      });

      if (userIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: {
            OR: [
              { actorUserId: { in: userIds } },
              { targetUserId: { in: userIds } },
            ],
          },
        });
      }

      await prisma.user.deleteMany({
        where: {
          email: {
            startsWith: PREFIX,
          },
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  async function createUser(role, permissions = []) {
    const email = `${PREFIX}${randomUUID()}@example.com`;
    createdEmails.push(email);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(PASSWORD),
        status: "ACTIVE",
        roles: {
          create: {
            role: { connect: { id: role.id } },
          },
        },
      },
    });

    for (const permission of permissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        update: {},
        create: {
          roleId: role.id,
          permissionId: permission.id,
        },
      });
    }

    return user;
  }

  async function login(user) {
    const uniqueIp = `10.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}`;
    const response = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", "http://localhost:5173")
      .set("X-Forwarded-For", uniqueIp)
      .send({
        email: user.email,
        password: PASSWORD,
      })
      .expect(200);

    return response.headers["set-cookie"];
  }

  it("should reject unauthenticated role-management requests", async () => {
    await request(app).get("/api/v1/admin/roles").expect(401);
  });

  it("should list roles for an authorized administrator", async () => {
    const admin = await createUser(adminRole, [userPermission]);

    const cookies = await login(admin);

    const response = await request(app)
      .get("/api/v1/admin/roles")
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "USER" }),
        expect.objectContaining({ name: "ADMIN" }),
        expect.objectContaining({ name: "SUPER_ADMIN" }),
      ]),
    );
  });

  it("should list permissions for an authorized administrator", async () => {
    const admin = await createUser(adminRole, [userPermission]);

    const cookies = await login(admin);

    const response = await request(app)
      .get("/api/v1/admin/permissions")
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "roles:read:any",
        }),
      ]),
    );
  });

  it("should retrieve a role and its permissions", async () => {
    const admin = await createUser(adminRole, [userPermission]);

    const cookies = await login(admin);

    const response = await request(app)
      .get(`/api/v1/admin/roles/${adminRole.id}`)
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(response.body.data).toMatchObject({
      id: adminRole.id,
      name: "ADMIN",
    });

    expect(response.body.data.permissions).toBeInstanceOf(Array);
  });

  it("should reject users without RBAC read permission", async () => {
    const user = await createUser(userRole);
    const cookies = await login(user);

    await request(app)
      .get("/api/v1/admin/roles")
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .expect(403);
  });

  it("should reject invalid role IDs", async () => {
    const admin = await createUser(adminRole, [userPermission]);

    const cookies = await login(admin);

    await request(app)
      .get("/api/v1/admin/roles/not-a-uuid")
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .expect(400);
  });

  it("should reject unknown role IDs", async () => {
    const admin = await createUser(adminRole, [userPermission]);

    const cookies = await login(admin);

    await request(app)
      .get(`/api/v1/admin/roles/${randomUUID()}`)
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .expect(404);
  });

  it("should reject role assignment without assignment permission", async () => {
    const user = await createUser(userRole);
    const target = await createUser(userRole);
    const cookies = await login(user);

    await request(app)
      .post(`/api/v1/admin/users/${target.id}/roles`)
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .send({ roleId: adminRole.id })
      .expect(403);
  });

  it("should reject invalid assignment payloads", async () => {
    const admin = await createUser(adminRole, [adminPermission]);

    const target = await createUser(userRole);
    const cookies = await login(admin);

    await request(app)
      .post(`/api/v1/admin/users/${target.id}/roles`)
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .send({
        roleId: adminRole.id,
        isAdmin: true,
      })
      .expect(400);
  });

  it("should reject role changes by an inactive administrator", async () => {
    const inactiveAdmin = await createUser(adminRole, [adminPermission]);

    const target = await createUser(userRole);

    // First authenticate while the administrator is ACTIVE.
    const cookies = await login(inactiveAdmin);

    // Then suspend the administrator.
    await prisma.user.update({
      where: { id: inactiveAdmin.id },
      data: { status: "SUSPENDED" },
    });

    // Attempt to assign a role.
    await request(app)
      .post(`/api/v1/admin/users/${target.id}/roles`)
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .send({ roleId: adminRole.id })
      .expect(401);

    // Attempt to revoke a role.
    await request(app)
      .delete(`/api/v1/admin/users/${target.id}/roles/${userRole.id}`)
      .set("Cookie", cookies)
      .set("Origin", "http://localhost:5173")
      .expect(401);
  });
});
