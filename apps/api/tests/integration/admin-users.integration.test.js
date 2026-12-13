import argon2 from "argon2";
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

const { default: app } = await import("../../src/app.js");
const { prisma } = await import("../../src/lib/prisma.js");

const EMAIL_PREFIX = "admin-users-test-";
const PASSWORD = "TestPassword!12345";
const ORIGIN = process.env.CLIENT_URL;

let admin;
let normalUser;
let adminToken;
let normalUserToken;

const createdUserIds = [];

async function createUser(email, status = "ACTIVE", firstName = "Test") {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await argon2.hash(PASSWORD),
      firstName,
      lastName: "User",
      status,
    },
  });

  createdUserIds.push(user.id);
  return user;
}

async function createSessionToken(userId) {
  const { createSession } =
    await import("../../src/modules/auth/session/session.service.js");

  const { signAccessToken } = await import("../../src/lib/jwt.js");

  const session = await createSession({
    userId,
    ipAddress: "127.0.0.1",
    userAgent: "Admin users integration test",
  });

  return signAccessToken({
    userId,
    sessionId: session.session.id,
  });
}

function adminRequest() {
  return request(app)
    .get("/api/v1/admin/users")
    .set("Cookie", `accessToken=${adminToken}`)
    .set("Origin", ORIGIN);
}

describe("GET /api/v1/admin/users", () => {
  beforeAll(async () => {
    await prisma.$connect();

    const adminRole = await prisma.role.findUnique({
      where: { name: "ADMIN" },
    });

    if (!adminRole) {
      throw new Error("ADMIN role is missing. Run the RBAC seed first.");
    }

    admin = await createUser(
      `${EMAIL_PREFIX}admin-${randomUUID()}@example.com`,
    );

    normalUser = await createUser(
      `${EMAIL_PREFIX}normal-${randomUUID()}@example.com`,
    );

    await prisma.userRole.create({
      data: {
        userId: admin.id,
        roleId: adminRole.id,
      },
    });

    adminToken = await createSessionToken(admin.id);
    normalUserToken = await createSessionToken(normalUser.id);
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

      await prisma.loginAttempt.deleteMany({
        where: {
          email: {
            startsWith: EMAIL_PREFIX,
          },
        },
      });

      if (userIds.length > 0) {
        await prisma.user.deleteMany({
          where: {
            id: { in: userIds },
          },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("returns paginated users for an authorized admin", async () => {
    const response = await adminRequest();

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(Array.isArray(response.body.data)).toBe(true);

    expect(response.body.pagination).toMatchObject({
      page: 1,
      limit: 20,
    });

    expect(response.body.pagination.totalItems).toBeGreaterThanOrEqual(2);
    expect(response.body.pagination.totalPages).toBeGreaterThanOrEqual(1);
    expect(response.body.pagination).toHaveProperty("hasNextPage");
    expect(response.body.pagination).toHaveProperty("hasPreviousPage");
  });

  it("uses default pagination values", async () => {
    const response = await adminRequest();

    expect(response.status).toBe(200);
    expect(response.body.pagination.page).toBe(1);
    expect(response.body.pagination.limit).toBe(20);
  });

  it("supports custom pagination", async () => {
    const response = await adminRequest().query({ page: 1, limit: 5 });

    expect(response.status).toBe(200);
    expect(response.body.pagination.page).toBe(1);
    expect(response.body.pagination.limit).toBe(5);
    expect(response.body.data.length).toBeLessThanOrEqual(5);
  });

  it("filters users by status", async () => {
    const response = await adminRequest().query({ status: "ACTIVE" });

    expect(response.status).toBe(200);

    expect(response.body.data.every((user) => user.status === "ACTIVE")).toBe(
      true,
    );
  });

  it("searches users by email", async () => {
    const response = await adminRequest().query({
      search: admin.email,
    });

    expect(response.status).toBe(200);

    expect(response.body.data.some((user) => user.id === admin.id)).toBe(true);

    expect(
      response.body.data.every((user) =>
        user.email.toLowerCase().includes(admin.email.toLowerCase()),
      ),
    ).toBe(true);
  });

  it("searches users by first name", async () => {
    const uniqueName = `Searchable${randomUUID().replaceAll("-", "")}`;

    const user = await createUser(
      `${EMAIL_PREFIX}${randomUUID()}@example.com`,
      "ACTIVE",
      uniqueName,
    );

    const response = await adminRequest().query({ search: uniqueName });

    expect(response.status).toBe(200);

    expect(response.body.data.some((item) => item.id === user.id)).toBe(true);
  });

  it("supports ascending email sorting", async () => {
    const response = await adminRequest().query({
      sortBy: "email",
      sortOrder: "asc",
    });

    expect(response.status).toBe(200);

    const emails = response.body.data.map((user) => user.email);
    const sortedEmails = [...emails].sort((a, b) => a.localeCompare(b));

    expect(emails).toEqual(sortedEmails);
  });

  it("supports descending email sorting", async () => {
    const response = await adminRequest().query({
      sortBy: "email",
      sortOrder: "desc",
    });

    expect(response.status).toBe(200);

    const emails = response.body.data.map((user) => user.email);
    const sortedEmails = [...emails].sort((a, b) => b.localeCompare(a));

    expect(emails).toEqual(sortedEmails);
  });

  it("does not expose sensitive user fields", async () => {
    const response = await adminRequest();

    expect(response.status).toBe(200);

    for (const user of response.body.data) {
      expect(user).not.toHaveProperty("passwordHash");
      expect(user).not.toHaveProperty("password");
    }
  });

  it("returns an empty result for a search with no matches", async () => {
    const response = await adminRequest().query({
      search: `no-match-${randomUUID()}`,
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(0);
    expect(response.body.pagination.totalPages).toBe(0);
  });

  it("rejects invalid page numbers", async () => {
    const response = await adminRequest().query({ page: 0 });

    expect(response.status).toBe(400);
  });

  it("rejects limits greater than 100", async () => {
    const response = await adminRequest().query({ limit: 101 });

    expect(response.status).toBe(400);
  });

  it("rejects invalid status filters", async () => {
    const response = await adminRequest().query({ status: "UNKNOWN" });

    expect(response.status).toBe(400);
  });

  it("rejects invalid sorting fields", async () => {
    const response = await adminRequest().query({ sortBy: "passwordHash" });

    expect(response.status).toBe(400);
  });

  it("rejects invalid sort order", async () => {
    const response = await adminRequest().query({ sortOrder: "random" });

    expect(response.status).toBe(400);
  });

  it("rejects empty search values", async () => {
    const response = await adminRequest().query({ search: " " });

    expect(response.status).toBe(400);
  });

  it("does not allow unauthenticated access", async () => {
    const response = await request(app)
      .get("/api/v1/admin/users")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(401);
  });

  it("does not allow users without permission", async () => {
    const response = await request(app)
      .get("/api/v1/admin/users")
      .set("Cookie", `accessToken=${normalUserToken}`)
      .set("Origin", ORIGIN);

    expect(response.status).toBe(403);
  });
});
