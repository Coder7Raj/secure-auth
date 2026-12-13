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

const EMAIL_PREFIX = "admin-status-test-";
const PASSWORD = "TestPassword!12345";
const ORIGIN = process.env.CLIENT_URL;

let admin;
let adminToken;

const createdUserIds = [];

async function createUser(status = "ACTIVE") {
  const user = await prisma.user.create({
    data: {
      email: `${EMAIL_PREFIX}${randomUUID()}@example.com`,
      passwordHash: await argon2.hash(PASSWORD),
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

  const result = await createSession({
    userId,
    ipAddress: "127.0.0.1",
    userAgent: "Admin status integration test",
  });

  return signAccessToken({
    userId,
    sessionId: result.session.id,
  });
}

async function createUserSession(userId) {
  const { createSession } =
    await import("../../src/modules/auth/session/session.service.js");

  return createSession({
    userId,
    ipAddress: "127.0.0.1",
    userAgent: "Admin status integration test",
  });
}

function updateStatus(userId, status, token = adminToken) {
  return request(app)
    .patch(`/api/v1/admin/users/${userId}/status`)
    .set("Cookie", `accessToken=${token}`)
    .set("Origin", ORIGIN)
    .send({ status });
}

describe("PATCH /api/v1/admin/users/:userId/status", () => {
  beforeAll(async () => {
    await prisma.$connect();

    admin = await createUser();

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

    adminToken = await createSessionToken(admin.id);
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        await prisma.$transaction(async (tx) => {
          await tx.loginAttempt.deleteMany({
            where: {
              userId: { in: createdUserIds },
            },
          });

          await tx.auditLog.deleteMany({
            where: {
              OR: [
                { actorUserId: { in: createdUserIds } },
                { targetUserId: { in: createdUserIds } },
              ],
            },
          });

          await tx.session.deleteMany({
            where: {
              userId: { in: createdUserIds },
            },
          });

          await tx.userRole.deleteMany({
            where: {
              userId: { in: createdUserIds },
            },
          });

          await tx.user.deleteMany({
            where: {
              id: { in: createdUserIds },
            },
          });
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("suspends an active user", async () => {
    const target = await createUser("ACTIVE");

    const response = await updateStatus(target.id, "SUSPENDED");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.data).toMatchObject({
      userId: target.id,
      previousStatus: "ACTIVE",
      status: "SUSPENDED",
      statusChanged: true,
    });

    const updatedUser = await prisma.user.findUnique({
      where: { id: target.id },
    });

    expect(updatedUser.status).toBe("SUSPENDED");
  });

  it("disables an active user", async () => {
    const target = await createUser("ACTIVE");

    const response = await updateStatus(target.id, "DISABLED");

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("DISABLED");
    expect(response.body.data.statusChanged).toBe(true);

    const updatedUser = await prisma.user.findUnique({
      where: { id: target.id },
    });

    expect(updatedUser.status).toBe("DISABLED");
  });

  it("activates a suspended user", async () => {
    const target = await createUser("SUSPENDED");

    const response = await updateStatus(target.id, "ACTIVE");

    expect(response.status).toBe(200);

    expect(response.body.data).toMatchObject({
      userId: target.id,
      previousStatus: "SUSPENDED",
      status: "ACTIVE",
      statusChanged: true,
      revokedSessionCount: 0,
    });
  });

  it("revokes active sessions when suspending a user", async () => {
    const target = await createUser("ACTIVE");

    await createUserSession(target.id);
    await createUserSession(target.id);

    const response = await updateStatus(target.id, "SUSPENDED");

    expect(response.status).toBe(200);
    expect(response.body.data.revokedSessionCount).toBe(2);

    const sessions = await prisma.session.findMany({
      where: { userId: target.id },
    });

    expect(sessions).toHaveLength(2);

    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);

    expect(
      sessions.every((session) => session.revokeReason === "ADMIN_ACTION"),
    ).toBe(true);
  });

  it("revokes active sessions when disabling a user", async () => {
    const target = await createUser("ACTIVE");

    await createUserSession(target.id);

    const response = await updateStatus(target.id, "DISABLED");

    expect(response.status).toBe(200);
    expect(response.body.data.revokedSessionCount).toBe(1);

    const session = await prisma.session.findFirst({
      where: { userId: target.id },
    });

    expect(session.revokedAt).not.toBeNull();
    expect(session.revokeReason).toBe("ADMIN_ACTION");
  });

  it("does not revoke sessions when activating a user", async () => {
    const target = await createUser("ACTIVE");

    const createdSession = await createUserSession(target.id);

    // Simulate a suspended account without invoking
    // the admin status-change session-revocation logic.
    await prisma.user.update({
      where: { id: target.id },
      data: { status: "SUSPENDED" },
    });

    const response = await updateStatus(target.id, "ACTIVE");

    expect(response.status).toBe(200);
    expect(response.body.data.revokedSessionCount).toBe(0);

    const session = await prisma.session.findUnique({
      where: { id: createdSession.session.id },
    });

    expect(session).not.toBeNull();
    expect(session.revokedAt).toBeNull();
  });

  it("does not create another status-change event when status is unchanged", async () => {
    const target = await createUser("ACTIVE");

    const response = await updateStatus(target.id, "ACTIVE");

    expect(response.status).toBe(200);

    expect(response.body.data).toMatchObject({
      previousStatus: "ACTIVE",
      status: "ACTIVE",
      statusChanged: false,
      revokedSessionCount: 0,
    });

    const auditEvents = await prisma.auditLog.count({
      where: {
        targetUserId: target.id,
        action: "USER_STATUS_CHANGED",
      },
    });

    expect(auditEvents).toBe(0);
  });

  it("records an audit event after changing user status", async () => {
    const target = await createUser("ACTIVE");

    const response = await updateStatus(target.id, "SUSPENDED");

    expect(response.status).toBe(200);

    const auditEvent = await prisma.auditLog.findFirst({
      where: {
        actorUserId: admin.id,
        targetUserId: target.id,
        action: "USER_STATUS_CHANGED",
      },
    });

    expect(auditEvent).not.toBeNull();

    expect(auditEvent.metadata).toMatchObject({
      previousStatus: "ACTIVE",
      newStatus: "SUSPENDED",
    });
  });

  it("returns 404 for a nonexistent user", async () => {
    const response = await updateStatus(
      "00000000-0000-4000-8000-000000000000",
      "SUSPENDED",
    );

    expect(response.status).toBe(404);
  });

  it("returns 400 for an invalid user ID", async () => {
    const response = await updateStatus("not-a-uuid", "SUSPENDED");

    expect(response.status).toBe(400);
  });

  it("rejects an invalid status", async () => {
    const target = await createUser();

    const response = await updateStatus(target.id, "PENDING_VERIFICATION");

    expect(response.status).toBe(400);
  });

  it("rejects a missing status", async () => {
    const target = await createUser();

    const response = await request(app)
      .patch(`/api/v1/admin/users/${target.id}/status`)
      .set("Cookie", `accessToken=${adminToken}`)
      .set("Origin", ORIGIN)
      .send({});

    expect(response.status).toBe(400);
  });

  it("does not allow unauthenticated requests", async () => {
    const target = await createUser();

    const response = await request(app)
      .patch(`/api/v1/admin/users/${target.id}/status`)
      .set("Origin", ORIGIN)
      .send({ status: "SUSPENDED" });

    expect(response.status).toBe(401);
  });

  it("does not allow users without permission", async () => {
    const target = await createUser();
    const normalUser = await createUser();

    const normalUserToken = await createSessionToken(normalUser.id);

    const response = await updateStatus(
      target.id,
      "SUSPENDED",
      normalUserToken,
    );

    expect(response.status).toBe(403);

    const unchangedUser = await prisma.user.findUnique({
      where: { id: target.id },
    });

    expect(unchangedUser.status).toBe("ACTIVE");
  });
});
