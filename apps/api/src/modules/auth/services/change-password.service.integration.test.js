import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Simulate audit persistence failure while keeping the real
// Prisma transaction and PostgreSQL database operational.
vi.mock("../../audit/audit-log.service.js", () => ({
  recordAuditEvent: vi.fn(),
}));

const TEST_EMAIL_PREFIX = "change-password-rollback-test-";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "http://invalid");

if (
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.port !== "5540" ||
  databaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Integration tests require secure_auth_test on localhost:5540",
  );
}

const { prisma } = await import("../../../lib/prisma.js");

const { recordAuditEvent } = await import("../../audit/audit-log.service.js");

const { hashPassword, verifyPassword } = await import("./password.service.js");

const { changePassword } = await import("./change-password.service.js");

const { createSession } = await import("../../auth/session/session.service.js");

const INITIAL_PASSWORD = "InitialPassword123!";
const NEW_PASSWORD = "NewSecurePassword456!";

const createdUserIds = [];

async function createTestUser() {
  const passwordHash = await hashPassword(INITIAL_PASSWORD);

  const user = await prisma.user.create({
    data: {
      email: `${TEST_EMAIL_PREFIX}${randomUUID()}@example.com`,
      passwordHash,
      status: "ACTIVE",
    },
  });

  createdUserIds.push(user.id);

  return user;
}

async function createTestSession(userId) {
  const result = await createSession({
    userId,
    ipAddress: "127.0.0.1",
    userAgent: "Password change rollback integration test",
    deviceName: "Test device",
  });

  return result.session;
}

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  if (createdUserIds.length > 0) {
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
        id: {
          in: createdUserIds,
        },
      },
    });
  }

  await prisma.$disconnect();
});

describe("Change password transaction rollback integration", () => {
  it("rolls back password and session changes when audit persistence fails", async () => {
    const user = await createTestUser();

    const currentSession = await createTestSession(user.id);
    const otherSession = await createTestSession(user.id);

    const originalUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
    });

    // Force the audit operation to fail inside the real transaction.
    recordAuditEvent.mockRejectedValue(new Error("Audit persistence failed"));

    await expect(
      changePassword({
        userId: user.id,
        currentSessionId: currentSession.id,
        currentPassword: INITIAL_PASSWORD,
        newPassword: NEW_PASSWORD,
        ipAddress: "127.0.0.1",
        userAgent: "Password change rollback integration test",
      }),
    ).rejects.toThrow("Audit persistence failed");

    // Verify that the password update was rolled back.
    const updatedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
    });

    expect(updatedUser.passwordHash).toBe(originalUser.passwordHash);
    expect(updatedUser.passwordChangedAt).toBe(originalUser.passwordChangedAt);

    expect(
      await verifyPassword(INITIAL_PASSWORD, updatedUser.passwordHash),
    ).toBe(true);

    expect(await verifyPassword(NEW_PASSWORD, updatedUser.passwordHash)).toBe(
      false,
    );

    // Verify that both sessions and their refresh tokens
    // remain unchanged after the transaction rollback.
    const sessions = await prisma.session.findMany({
      where: {
        id: {
          in: [currentSession.id, otherSession.id],
        },
      },
      include: {
        refreshTokens: true,
      },
    });

    expect(sessions).toHaveLength(2);

    for (const session of sessions) {
      expect(session.revokedAt).toBeNull();
      expect(session.revokeReason).toBeNull();

      expect(session.refreshTokens.length).toBeGreaterThan(0);

      for (const refreshToken of session.refreshTokens) {
        expect(refreshToken.revokedAt).toBeNull();
      }
    }

    // The failed operation must not leave a success audit record.
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        targetUserId: user.id,
        action: "PASSWORD_CHANGED",
      },
    });

    expect(auditLogs).toHaveLength(0);

    expect(recordAuditEvent).toHaveBeenCalledTimes(1);
    expect(recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: user.id,
        targetUserId: user.id,
        action: "PASSWORD_CHANGED",
      }),
      expect.objectContaining({
        db: expect.any(Object),
      }),
    );
  });
});
