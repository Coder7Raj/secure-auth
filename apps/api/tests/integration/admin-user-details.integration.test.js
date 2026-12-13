import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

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

const EMAIL_PREFIX = "admin-user-details-test-";
const PASSWORD = "TestPassword!12345";

let admin;
let targetUser;
let adminToken;

const createdUserIds = [];

async function createUser(email, status = "ACTIVE") {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await argon2.hash(PASSWORD),
      status,
    },
  });

  createdUserIds.push(user.id);
  return user;
}

async function createAdminSession(userId) {
  const { createSession } =
    await import("../../src/modules/auth/session/session.service.js");

  return createSession({
    userId,
    ipAddress: "127.0.0.1",
    userAgent: "Admin integration test",
  });
}

beforeAll(async () => {
  await prisma.$connect();

  admin = await createUser(`${EMAIL_PREFIX}admin@example.com`);
  targetUser = await createUser(`${EMAIL_PREFIX}target@example.com`);

  const adminRole = await prisma.role.findUnique({
    where: { name: "ADMIN" },
  });

  if (!adminRole) {
    throw new Error("ADMIN role is missing. Run the RBAC seed first.");
  }

  await prisma.userRole.create({
    data: {
      userId: admin.id,
      roleId: adminRole.id,
    },
  });

  const { signAccessToken } = await import("../../src/lib/jwt.js");

  const session = await createAdminSession(admin.id);

  adminToken = await signAccessToken({
    userId: admin.id,
    sessionId: session.session.id,
  });
});

async function cleanupTestRecords() {
  if (createdUserIds.length === 0) return;

  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: { in: createdUserIds } },
        { targetUserId: { in: createdUserIds } },
      ],
    },
  });

  await prisma.loginAttempt.deleteMany({
    where: {
      userId: { in: createdUserIds },
    },
  });
}

beforeEach(async () => {
  await cleanupTestRecords();
});

afterAll(async () => {
  try {
    await cleanupTestRecords();

    await prisma.user.deleteMany({
      where: {
        id: { in: createdUserIds },
      },
    });
  } finally {
    await prisma.$disconnect();
  }
});

describe("GET /api/v1/admin/users/:userId", () => {
  it("returns user details for an authorized admin", async () => {
    const response = await request(app)
      .get(`/api/v1/admin/users/${targetUser.id}`)
      .set("Cookie", `accessToken=${adminToken}`)
      .set("Origin", process.env.CLIENT_URL);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.data.user).toMatchObject({
      id: targetUser.id,
      email: targetUser.email,
      status: "ACTIVE",
    });

    expect(response.body.data).toHaveProperty("activeSessions");
    expect(response.body.data).toHaveProperty("recentLoginAttempts");
    expect(response.body.data).toHaveProperty("recentAuditLogs");

    expect(response.body.data.user).not.toHaveProperty("passwordHash");
  });

  it("returns 404 for a nonexistent user", async () => {
    const response = await request(app)
      .get("/api/v1/admin/users/00000000-0000-4000-8000-000000000000")
      .set("Cookie", `accessToken=${adminToken}`)
      .set("Origin", process.env.CLIENT_URL);

    expect(response.status).toBe(404);
  });

  it("returns 400 for an invalid user ID", async () => {
    const response = await request(app)
      .get("/api/v1/admin/users/not-a-uuid")
      .set("Cookie", `accessToken=${adminToken}`)
      .set("Origin", process.env.CLIENT_URL);

    expect(response.status).toBe(400);
  });

  it("does not expose details to unauthenticated requests", async () => {
    const response = await request(app)
      .get(`/api/v1/admin/users/${targetUser.id}`)
      .set("Origin", process.env.CLIENT_URL);

    expect(response.status).toBe(401);
  });

  it("does not expose details to users without permission", async () => {
    const normalUser = await createUser(`${EMAIL_PREFIX}normal@example.com`);

    const session = await createAdminSession(normalUser.id);
    const { signAccessToken } = await import("../../src/lib/jwt.js");
    const token = await signAccessToken({
      userId: normalUser.id,
      sessionId: session.session.id,
    });

    const response = await request(app)
      .get(`/api/v1/admin/users/${targetUser.id}`)
      .set("Cookie", `accessToken=${token}`)
      .set("Origin", process.env.CLIENT_URL);

    expect(response.status).toBe(403);
  });
});
