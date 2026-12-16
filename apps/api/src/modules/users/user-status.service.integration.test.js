import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

// --------------------------------------------------
// TEST DATABASE SAFETY GUARD
// --------------------------------------------------

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required for user-status integration tests.",
  );
}

const parsedDatabaseUrl = new URL(databaseUrl);

if (
  parsedDatabaseUrl.hostname !== "localhost" ||
  parsedDatabaseUrl.port !== "5540" ||
  parsedDatabaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "User-status integration tests may only run against localhost:5540/secure_auth_test.",
  );
}

// Import Prisma-dependent modules only after the database guard.
const { prisma } = await import("../../lib/prisma.js");

const { hashRefreshToken } = await import("../../lib/refresh-token.js");

const { createSession } = await import("../auth/session/session.service.js");

const { updateUserStatus } = await import("./user-status.service.js");

// --------------------------------------------------
// FIXTURES
// --------------------------------------------------

let actor;
let target;

const createdUserIds = [];

async function createTestUser({ status = "ACTIVE" } = {}) {
  const user = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: `user-status-${randomUUID()}@example.test`,
      passwordHash: "integration-test-password-hash",
      status,
    },
  });

  createdUserIds.push(user.id);

  return user;
}

async function createTargetSession() {
  return createSession({
    userId: target.id,
    ipAddress: "127.0.0.1",
    userAgent: "SecureAuth integration test",
  });
}

async function updateTargetStatus(status) {
  return updateUserStatus({
    actorUserId: actor.id,
    targetUserId: target.id,
    status,
    ipAddress: "127.0.0.1",
    userAgent: "SecureAuth integration test",
  });
}

async function findStatusAuditEvents() {
  return prisma.auditLog.findMany({
    where: {
      actorUserId: actor.id,
      targetUserId: target.id,
      action: "USER_STATUS_CHANGED",
      resource: "USER",
      resourceId: target.id,
    },
    orderBy: {
      createdAt: "asc",
    },
  });
}

async function assignRole(userId, roleName) {
  const role = await prisma.role.findUnique({
    where: { name: roleName },
    select: { id: true },
  });

  if (!role) {
    throw new Error(`Missing seeded role: ${roleName}`);
  }

  await prisma.userRole.create({
    data: {
      userId,
      roleId: role.id,
    },
  });
}

async function runWithOnlyOneActiveSuperAdmin(testFn) {
  const otherActiveSuperAdmins = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      roles: { some: { role: { name: "SUPER_ADMIN" } } },
      id: { not: target.id },
    },
    select: { id: true },
  });
  const otherIds = otherActiveSuperAdmins.map(({ id }) => id);

  try {
    if (otherIds.length > 0) {
      await prisma.user.updateMany({
        where: { id: { in: otherIds } },
        data: { status: "SUSPENDED" },
      });
    }

    await assignRole(target.id, "SUPER_ADMIN");
    return await testFn();
  } finally {
    if (otherIds.length > 0) {
      await prisma.user.updateMany({
        where: { id: { in: otherIds } },
        data: { status: "ACTIVE" },
      });
    }
  }
}

// --------------------------------------------------
// SETUP AND CLEANUP
// --------------------------------------------------

beforeEach(async () => {
  actor = await createTestUser();
  target = await createTestUser();
});

afterEach(async () => {
  if (createdUserIds.length === 0) {
    return;
  }

  // AuditLog relations use SetNull, so remove our audit
  // records explicitly before deleting the fixture users.
  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        {
          actorUserId: {
            in: createdUserIds,
          },
        },
        {
          targetUserId: {
            in: createdUserIds,
          },
        },
      ],
    },
  });

  // User deletion cascades to sessions and refresh tokens.
  await prisma.user.deleteMany({
    where: {
      id: {
        in: createdUserIds,
      },
    },
  });

  createdUserIds.length = 0;
});

afterAll(async () => {
  await prisma.$disconnect();
});

// --------------------------------------------------
// TESTS
// --------------------------------------------------

describe("updateUserStatus integration", () => {
  it("should prevent suspending the last active SUPER_ADMIN", async () => {
    await runWithOnlyOneActiveSuperAdmin(async () => {
      await expect(updateTargetStatus("SUSPENDED")).rejects.toMatchObject({
        statusCode: 409,
      });

      const unchangedUser = await prisma.user.findUnique({
        where: { id: target.id },
        select: { status: true },
      });

      expect(unchangedUser.status).toBe("ACTIVE");
    });
  });

  it("should prevent disabling the last active SUPER_ADMIN", async () => {
    await runWithOnlyOneActiveSuperAdmin(async () => {
      await expect(updateTargetStatus("DISABLED")).rejects.toMatchObject({
        statusCode: 409,
      });

      const unchangedUser = await prisma.user.findUnique({
        where: { id: target.id },
        select: { status: true },
      });

      expect(unchangedUser.status).toBe("ACTIVE");
    });
  });
  // ----------------------------------------------
  // SUSPENSION
  // ----------------------------------------------

  it("should suspend an active user", async () => {
    const result = await updateTargetStatus("SUSPENDED");

    const updatedUser = await prisma.user.findUnique({
      where: {
        id: target.id,
      },
      select: {
        status: true,
      },
    });

    expect(result).toMatchObject({
      success: true,
      status: "SUSPENDED",
      previousStatus: "ACTIVE",
      statusChanged: true,
      revokedSessionCount: 0,
    });

    expect(updatedUser.status).toBe("SUSPENDED");

    const auditEvents = await findStatusAuditEvents();

    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].metadata).toMatchObject({
      previousStatus: "ACTIVE",
      newStatus: "SUSPENDED",
      revokedSessionCount: 0,
    });
  });

  // ----------------------------------------------
  // DEACTIVATION
  // ----------------------------------------------

  it("should disable an active user", async () => {
    const result = await updateTargetStatus("DISABLED");

    const updatedUser = await prisma.user.findUnique({
      where: {
        id: target.id,
      },
      select: {
        status: true,
      },
    });

    expect(result).toMatchObject({
      success: true,
      status: "DISABLED",
      previousStatus: "ACTIVE",
      statusChanged: true,
    });

    expect(updatedUser.status).toBe("DISABLED");

    const auditEvents = await findStatusAuditEvents();

    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].metadata).toMatchObject({
      previousStatus: "ACTIVE",
      newStatus: "DISABLED",
    });
  });

  // ----------------------------------------------
  // SESSION AND REFRESH TOKEN REVOCATION
  // ----------------------------------------------

  it("should revoke all sessions and refresh tokens when suspending a user", async () => {
    const firstSession = await createTargetSession();
    const secondSession = await createTargetSession();

    const result = await updateTargetStatus("SUSPENDED");

    expect(result.revokedSessionCount).toBe(2);

    const sessions = await prisma.session.findMany({
      where: {
        userId: target.id,
      },
    });

    expect(sessions).toHaveLength(2);

    for (const session of sessions) {
      expect(session.revokedAt).toBeInstanceOf(Date);
      expect(session.revokeReason).toBe("ADMIN_ACTION");
    }

    const tokens = await prisma.refreshToken.findMany({
      where: {
        sessionId: {
          in: [firstSession.session.id, secondSession.session.id],
        },
      },
    });

    expect(tokens).toHaveLength(2);

    for (const token of tokens) {
      expect(token.revokedAt).toBeInstanceOf(Date);
    }

    const auditEvents = await findStatusAuditEvents();

    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].metadata).toMatchObject({
      previousStatus: "ACTIVE",
      newStatus: "SUSPENDED",
      revokedSessionCount: 2,
    });
  });

  it("should revoke all sessions and refresh tokens when disabling a user", async () => {
    const firstSession = await createTargetSession();
    const secondSession = await createTargetSession();

    const result = await updateTargetStatus("DISABLED");

    expect(result.revokedSessionCount).toBe(2);

    const sessions = await prisma.session.findMany({
      where: {
        userId: target.id,
      },
    });

    expect(sessions).toHaveLength(2);

    expect(
      sessions.every(
        (session) =>
          session.revokedAt instanceof Date &&
          session.revokeReason === "ADMIN_ACTION",
      ),
    ).toBe(true);

    const tokens = await prisma.refreshToken.findMany({
      where: {
        sessionId: {
          in: [firstSession.session.id, secondSession.session.id],
        },
      },
    });

    expect(tokens).toHaveLength(2);

    expect(tokens.every((token) => token.revokedAt instanceof Date)).toBe(true);
  });

  // ----------------------------------------------
  // IDEMPOTENCY
  // ----------------------------------------------

  it("should not create duplicate audit events when suspension is repeated", async () => {
    await createTargetSession();

    const firstResult = await updateTargetStatus("SUSPENDED");
    const secondResult = await updateTargetStatus("SUSPENDED");

    expect(firstResult).toMatchObject({
      statusChanged: true,
      revokedSessionCount: 1,
    });

    expect(secondResult).toMatchObject({
      statusChanged: false,
      revokedSessionCount: 0,
    });

    const auditEvents = await findStatusAuditEvents();

    expect(auditEvents).toHaveLength(1);
  });

  // ----------------------------------------------
  // REACTIVATION
  // ----------------------------------------------

  it("should reactivate a suspended user without restoring old sessions", async () => {
    const originalSession = await createTargetSession();

    await updateTargetStatus("SUSPENDED");

    const result = await updateTargetStatus("ACTIVE");

    expect(result).toMatchObject({
      success: true,
      status: "ACTIVE",
      previousStatus: "SUSPENDED",
      statusChanged: true,
      revokedSessionCount: 0,
    });

    const updatedUser = await prisma.user.findUnique({
      where: {
        id: target.id,
      },
    });

    expect(updatedUser.status).toBe("ACTIVE");

    const oldSession = await prisma.session.findUnique({
      where: {
        id: originalSession.session.id,
      },
    });

    expect(oldSession.revokedAt).toBeInstanceOf(Date);

    const oldRefreshToken = await prisma.refreshToken.findUnique({
      where: {
        tokenHash: hashRefreshToken(originalSession.refreshToken),
      },
    });

    expect(oldRefreshToken.revokedAt).toBeInstanceOf(Date);

    const auditEvents = await findStatusAuditEvents();

    expect(auditEvents).toHaveLength(2);

    expect(auditEvents[0].metadata).toMatchObject({
      previousStatus: "ACTIVE",
      newStatus: "SUSPENDED",
    });

    expect(auditEvents[1].metadata).toMatchObject({
      previousStatus: "SUSPENDED",
      newStatus: "ACTIVE",
    });
  });

  // ----------------------------------------------
  // UNKNOWN USER
  // ----------------------------------------------

  it("should reject an unknown target user", async () => {
    await expect(
      updateUserStatus({
        actorUserId: actor.id,
        targetUserId: randomUUID(),
        status: "SUSPENDED",
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  // ----------------------------------------------
  // TRANSACTION ROLLBACK
  // ----------------------------------------------

  it("should roll back the status change and session revocation when audit creation fails", async () => {
    const session = await createTargetSession();

    // This UUID does not belong to an existing user.
    // The audit actor foreign-key constraint should fail.
    const nonexistentActorId = randomUUID();

    await expect(
      updateUserStatus({
        actorUserId: nonexistentActorId,
        targetUserId: target.id,
        status: "SUSPENDED",
        ipAddress: "127.0.0.1",
        userAgent: "SecureAuth integration test",
      }),
    ).rejects.toThrow();

    const unchangedUser = await prisma.user.findUnique({
      where: {
        id: target.id,
      },
    });

    expect(unchangedUser.status).toBe("ACTIVE");

    const unchangedSession = await prisma.session.findUnique({
      where: {
        id: session.session.id,
      },
    });

    expect(unchangedSession.revokedAt).toBeNull();

    const unchangedRefreshToken = await prisma.refreshToken.findUnique({
      where: {
        tokenHash: hashRefreshToken(session.refreshToken),
      },
    });

    expect(unchangedRefreshToken.revokedAt).toBeNull();

    const auditEvents = await prisma.auditLog.findMany({
      where: {
        targetUserId: target.id,
        action: "USER_STATUS_CHANGED",
      },
    });

    expect(auditEvents).toHaveLength(0);
  });
});
