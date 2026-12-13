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

// Safety guard: never run these integration tests against a non-test database.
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
    "Admin integration tests require localhost:5540/secure_auth_test.",
  );
}

// Import application modules only after the database safety guard.
const { default: app } = await import("../../app.js");
const { prisma } = await import("../../lib/prisma.js");
const { hashPassword } = await import("../auth/services/password.service.js");

const API = "/api/v1";
const CLIENT_ORIGIN = process.env.CLIENT_URL || "http://localhost:5173";

const PASSWORD = "Integration-Test-Password-2026!";

let createdUserIds = [];

async function createTestUser(roleName = "USER", status = "ACTIVE") {
  const role = await prisma.role.findUnique({
    where: { name: roleName },
  });

  if (!role) {
    throw new Error(
      `Role "${roleName}" does not exist. Run the RBAC seed first.`,
    );
  }

  const email = `admin-http-test-${randomUUID()}@example.com`;
  const passwordHash = await hashPassword(PASSWORD);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      status,
    },
  });

  createdUserIds.push(user.id);

  await prisma.userRole.create({
    data: {
      userId: user.id,
      roleId: role.id,
    },
  });

  return { ...user, email };
}

// async function loginAndGetCookies(user) {
//   const response = await request(app)
//     .post(`${API}/auth/login`)
//     .set("Origin", CLIENT_ORIGIN)
//     .send({
//       email: user.email,
//       password: PASSWORD,
//     })
//     .expect(200);

//   const setCookies = response.headers["set-cookie"];

//   if (!setCookies || setCookies.length === 0) {
//     throw new Error("Login did not return authentication cookies.");
//   }

//   return setCookies.map((cookie) => cookie.split(";")[0]).join("; ");
// }
const authCookieCache = new Map();

async function loginAndGetCookies(user) {
  const uniqueIp = `10.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}`;
  const email = typeof user === "string" ? user : user.email;

  if (typeof email !== "string") {
    throw new TypeError("loginAndGetCookies requires an email string.");
  }

  if (authCookieCache.has(email)) {
    return authCookieCache.get(email);
  }

  const response = await request(app)
    .post("/api/v1/auth/login")
    .set("Origin", CLIENT_ORIGIN)
    .set("X-Forwarded-For", uniqueIp)
    .send({
      email,
      password: PASSWORD,
    })
    .expect(200);

  const setCookies = response.headers["set-cookie"];

  if (!setCookies?.length) {
    throw new Error("Login did not return authentication cookies.");
  }

  const cookies = setCookies.map((cookie) => cookie.split(";")[0]).join("; ");

  authCookieCache.set(email, cookies);

  return cookies;
}

async function authenticateAs(user) {
  return loginAndGetCookies(user);
}

async function cleanupTestUsers() {
  if (createdUserIds.length === 0) return;

  try {
    // Remove login history while its test-owned email prefix is identifiable.
    await prisma.loginAttempt.deleteMany({
      where: {
        email: {
          startsWith: "admin-http-test-",
        },
      },
    });

    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: createdUserIds } },
          { targetUserId: { in: createdUserIds } },
        ],
      },
    });

    await prisma.user.deleteMany({
      where: {
        id: { in: createdUserIds },
      },
    });
  } finally {
    createdUserIds = [];
  }
}

describe("Admin API integration tests", () => {
  let admin;
  let regularUser;
  let targetUser;
  let adminCookies;

  beforeAll(async () => {
    // The test database must already have the system roles and permissions.
    const adminRole = await prisma.role.findUnique({
      where: { name: "ADMIN" },
    });

    const userRole = await prisma.role.findUnique({
      where: { name: "USER" },
    });

    if (!adminRole || !userRole) {
      throw new Error("RBAC seed is missing ADMIN or USER roles.");
    }
  });

  beforeEach(async () => {
    admin = await createTestUser("ADMIN");
    regularUser = await createTestUser("USER");
    targetUser = await createTestUser("USER");

    adminCookies = await authenticateAs(admin);
  });

  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    authCookieCache.clear();
    await prisma.$disconnect();
  });

  describe("GET /admin/users", () => {
    it("rejects unauthenticated requests", async () => {
      await request(app).get(`${API}/admin/users`).expect(401);
    });

    it("rejects authenticated users without the required permission", async () => {
      const cookies = await authenticateAs(regularUser);

      await request(app)
        .get(`${API}/admin/users`)
        .set("Cookie", cookies)
        .expect(403);
    });

    it("allows an admin to list users", async () => {
      const response = await request(app)
        .get(`${API}/admin/users`)
        .set("Cookie", adminCookies)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);

      expect(response.body.data.some((user) => user.id === targetUser.id)).toBe(
        true,
      );

      expect(response.body.pagination).toBeDefined();
    });

    it("supports pagination, status filtering, and sorting", async () => {
      const response = await request(app)
        .get(`${API}/admin/users`)
        .query({
          page: 1,
          limit: 10,
          status: "ACTIVE",
          sortBy: "email",
          sortOrder: "asc",
        })
        .set("Cookie", adminCookies)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeLessThanOrEqual(10);

      for (const user of response.body.data) {
        expect(user.status).toBe("ACTIVE");
      }

      expect(response.body.pagination).toBeDefined();
    });

    it("supports searching users by email", async () => {
      const response = await request(app)
        .get(`${API}/admin/users`)
        .query({
          search: targetUser.email,
        })
        .set("Cookie", adminCookies)
        .expect(200);

      expect(response.body.data.some((user) => user.id === targetUser.id)).toBe(
        true,
      );
    });

    it("rejects invalid pagination and filter values", async () => {
      await request(app)
        .get(`${API}/admin/users`)
        .query({
          page: 0,
          limit: 500,
          status: "INVALID_STATUS",
        })
        .set("Cookie", adminCookies)
        .expect(400);
    });
  });

  describe("PATCH /admin/users/:userId/status", () => {
    it("rejects unauthenticated requests", async () => {
      await request(app)
        .patch(`${API}/admin/users/${targetUser.id}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .send({ status: "SUSPENDED" })
        .expect(401);
    });

    it("rejects users without the required permission", async () => {
      const cookies = await authenticateAs(regularUser);

      await request(app)
        .patch(`${API}/admin/users/${targetUser.id}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", cookies)
        .send({ status: "SUSPENDED" })
        .expect(403);
    });

    it("rejects an invalid user ID", async () => {
      await request(app)
        .patch(`${API}/admin/users/not-a-uuid/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", adminCookies)
        .send({ status: "SUSPENDED" })
        .expect(400);
    });

    it("rejects an invalid status", async () => {
      await request(app)
        .patch(`${API}/admin/users/${targetUser.id}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", adminCookies)
        .send({ status: "BANNED" })
        .expect(400);
    });

    it("returns 404 when the target user does not exist", async () => {
      await request(app)
        .patch(`${API}/admin/users/${randomUUID()}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", adminCookies)
        .send({ status: "SUSPENDED" })
        .expect(404);
    });

    it("allows an admin to suspend a user and records an audit event", async () => {
      const response = await request(app)
        .patch(`${API}/admin/users/${targetUser.id}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", adminCookies)
        .send({ status: "SUSPENDED" })
        .expect(200);

      expect(response.body.success).toBe(true);

      const updatedUser = await prisma.user.findUnique({
        where: { id: targetUser.id },
      });

      expect(updatedUser.status).toBe("SUSPENDED");

      const auditEvent = await prisma.auditLog.findFirst({
        where: {
          actorUserId: admin.id,
          targetUserId: targetUser.id,
          action: "USER_STATUS_CHANGED",
        },
        orderBy: { createdAt: "desc" },
      });

      expect(auditEvent).not.toBeNull();
    });

    it("revokes the target user's active sessions when suspending them", async () => {
      // Login as the target so a real session is created.
      await authenticateAs(targetUser);

      const sessionsBefore = await prisma.session.findMany({
        where: {
          userId: targetUser.id,
          revokedAt: null,
        },
      });

      expect(sessionsBefore.length).toBeGreaterThan(0);

      await request(app)
        .patch(`${API}/admin/users/${targetUser.id}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", adminCookies)
        .send({ status: "SUSPENDED" })
        .expect(200);

      const sessionsAfter = await prisma.session.findMany({
        where: {
          id: { in: sessionsBefore.map((session) => session.id) },
        },
      });

      expect(sessionsAfter.length).toBe(sessionsBefore.length);

      for (const session of sessionsAfter) {
        expect(session.revokedAt).not.toBeNull();
      }
    });

    it("allows an admin to reactivate a suspended user", async () => {
      const suspendedUser = await createTestUser("USER", "SUSPENDED");

      await request(app)
        .patch(`${API}/admin/users/${suspendedUser.id}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", adminCookies)
        .send({ status: "ACTIVE" })
        .expect(200);

      const updatedUser = await prisma.user.findUnique({
        where: { id: suspendedUser.id },
      });

      expect(updatedUser.status).toBe("ACTIVE");
    });

    it("does not create a duplicate status-change audit event when the status is unchanged", async () => {
      const response = await request(app)
        .patch(`${API}/admin/users/${targetUser.id}/status`)
        .set("Origin", CLIENT_ORIGIN)
        .set("Cookie", adminCookies)
        .send({ status: "ACTIVE" })
        .expect(200);

      expect(response.body.success).toBe(true);

      const auditEvents = await prisma.auditLog.count({
        where: {
          actorUserId: admin.id,
          targetUserId: targetUser.id,
          action: "USER_STATUS_CHANGED",
        },
      });

      expect(auditEvents).toBe(0);
    });
  });
});
