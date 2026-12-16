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
const { default: app } = await import("../../app.js");
const { prisma } = await import("../../lib/prisma.js");
const { hashPassword } = await import("../auth/services/password.service.js");

const EMAIL_PREFIX = "admin-users-http-test-";
const PASSWORD = "StrongPassword123!";
const ORIGIN = "http://localhost:5173";

describe("GET /api/v1/admin/users", () => {
  const createdEmails = [];

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    try {
      const users = await prisma.user.findMany({
        where: {
          email: {
            startsWith: EMAIL_PREFIX,
          },
        },
        select: {
          id: true,
        },
      });

      const userIds = users.map((user) => user.id);

      // Remove login history before deleting users.
      await prisma.loginAttempt.deleteMany({
        where: {
          email: {
            startsWith: EMAIL_PREFIX,
          },
        },
      });

      // Remove audit history before deleting users.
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
          id: { in: userIds },
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  async function createTestUser({
    roleName = "USER",
    status = "ACTIVE",
    firstName = "Admin",
    lastName = "Test",
  } = {}) {
    const email = `${EMAIL_PREFIX}${randomUUID()}@example.com`;

    createdEmails.push(email);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(PASSWORD),
        firstName,
        lastName,
        status,
      },
    });

    const role = await prisma.role.findUnique({
      where: {
        name: roleName,
      },
    });

    if (!role) {
      throw new Error(
        `Role "${roleName}" not found. Run the RBAC seed before integration tests.`,
      );
    }

    await prisma.userRole.create({
      data: {
        userId: user.id,
        roleId: role.id,
      },
    });

    return user;
  }

  //   async function login(user) {
  //     const response = await request(app)
  //       .post("/api/v1/auth/login")
  //       .set("Origin", ORIGIN)
  //       .send({
  //         email: user.email,
  //         password: PASSWORD,
  //       })
  //       .expect(200);

  //     const cookies = response.headers["set-cookie"];

  //     expect(cookies).toBeDefined();

  //     return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
  //   }

  async function login(user) {
    const uniqueIp = `10.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}.${parseInt(randomUUID().slice(0, 2), 16)}`;

    const response = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", ORIGIN)
      .set("X-Forwarded-For", uniqueIp)
      .send({
        email: user.email,
        password: PASSWORD,
      })
      .expect(200);

    const cookies = response.headers["set-cookie"];

    expect(cookies).toBeDefined();

    return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
  }

  async function createAuthenticatedUser(options = {}) {
    const user = await createTestUser(options);
    const cookie = await login(user);

    return { user, cookie };
  }

  it("should list users for an authenticated admin", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    const response = await request(app)
      .get("/api/v1/admin/users")
      .set("Cookie", cookie)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toBeInstanceOf(Array);

    expect(response.body.pagination).toMatchObject({
      page: 1,
      limit: 20,
    });
  });

  it("should reject unauthenticated requests", async () => {
    const response = await request(app).get("/api/v1/admin/users").expect(401);

    expect(response.body.success).toBe(false);
  });

  it("should reject authenticated users without administrative permission", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "USER",
    });

    const response = await request(app)
      .get("/api/v1/admin/users")
      .set("Cookie", cookie)
      .expect(403);

    expect(response.body.success).toBe(false);
  });

  it("should paginate user results", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    const response = await request(app)
      .get("/api/v1/admin/users?page=1&limit=5")
      .set("Cookie", cookie)
      .expect(200);

    expect(response.body.data.length).toBeLessThanOrEqual(5);

    expect(response.body.pagination).toMatchObject({
      page: 1,
      limit: 5,
    });

    expect(response.body.pagination.totalItems).toBeGreaterThanOrEqual(1);
    expect(response.body.pagination.totalPages).toBeGreaterThanOrEqual(1);
  });

  it("should filter users by status", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    const target = await createTestUser({
      status: "SUSPENDED",
    });

    const response = await request(app)
      .get("/api/v1/admin/users?status=SUSPENDED")
      .set("Cookie", cookie)
      .expect(200);

    expect(response.body.data.some((user) => user.id === target.id)).toBe(true);

    expect(
      response.body.data.every((user) => user.status === "SUSPENDED"),
    ).toBe(true);
  });

  it("should search users by email", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    const target = await createTestUser({
      firstName: "Searchable",
      lastName: "Account",
    });

    const response = await request(app)
      .get(`/api/v1/admin/users?search=${encodeURIComponent(target.email)}`)
      .set("Cookie", cookie)
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].id).toBe(target.id);
  });

  it("should search users by first and last name", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    const target = await createTestUser({
      firstName: "UniqueFirstName",
      lastName: "UniqueLastName",
    });

    const firstNameResponse = await request(app)
      .get("/api/v1/admin/users?search=UniqueFirstName")
      .set("Cookie", cookie)
      .expect(200);

    expect(
      firstNameResponse.body.data.some((user) => user.id === target.id),
    ).toBe(true);

    const lastNameResponse = await request(app)
      .get("/api/v1/admin/users?search=UniqueLastName")
      .set("Cookie", cookie)
      .expect(200);

    expect(
      lastNameResponse.body.data.some((user) => user.id === target.id),
    ).toBe(true);
  });

  it("should support sorting by email", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    const response = await request(app)
      .get("/api/v1/admin/users?sortBy=email&sortOrder=asc")
      .set("Cookie", cookie)
      .expect(200);

    const emails = response.body.data.map((user) => user.email);

    expect(emails).toEqual([...emails].sort((a, b) => a.localeCompare(b)));
  });

  it("should not expose password hashes or sensitive authentication data", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    const response = await request(app)
      .get("/api/v1/admin/users")
      .set("Cookie", cookie)
      .expect(200);

    for (const user of response.body.data) {
      expect(user).not.toHaveProperty("passwordHash");
      expect(user).not.toHaveProperty("password");
      expect(user).not.toHaveProperty("accessToken");
      expect(user).not.toHaveProperty("refreshToken");
    }
  });

  it("should reject invalid pagination parameters", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    await request(app)
      .get("/api/v1/admin/users?page=0")
      .set("Cookie", cookie)
      .expect(400);

    await request(app)
      .get("/api/v1/admin/users?limit=101")
      .set("Cookie", cookie)
      .expect(400);
  });

  it("should reject invalid status filters", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    await request(app)
      .get("/api/v1/admin/users?status=INVALID")
      .set("Cookie", cookie)
      .expect(400);
  });

  it("should reject unsupported sorting fields", async () => {
    const { cookie } = await createAuthenticatedUser({
      roleName: "ADMIN",
    });

    await request(app)
      .get("/api/v1/admin/users?sortBy=passwordHash")
      .set("Cookie", cookie)
      .expect(400);
  });
});
