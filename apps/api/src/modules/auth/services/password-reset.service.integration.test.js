import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_EMAIL_PREFIX = "password-reset-workflow-test-";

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

const { hashPassword, verifyPassword } = await import("./password.service.js");

const { createPasswordResetToken } =
  await import("./password-reset-token.service.js");

const { resetPassword } = await import("./password-reset.service.js");

const { createSession } = await import("../../auth/session/session.service.js");

const INITIAL_PASSWORD = "InitialPassword123!";
const NEW_PASSWORD = "NewSecurePassword456!";

const createdUserIds = [];

async function createTestUser(status = "ACTIVE") {
  const passwordHash = await hashPassword(INITIAL_PASSWORD);

  const user = await prisma.user.create({
    data: {
      email: `${TEST_EMAIL_PREFIX}${randomUUID()}@example.com`,
      passwordHash,
      status,
    },
  });

  createdUserIds.push(user.id);

  return user;
}

async function createTestSession(userId) {
  const result = await createSession({
    userId,
    ipAddress: "127.0.0.1",
    userAgent: "Password reset integration test",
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
        targetUserId: {
          in: createdUserIds,
        },
      },
    });

    await prisma.passwordResetToken.deleteMany({
      where: {
        userId: {
          in: createdUserIds,
        },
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

describe("Password reset service integration", () => {
  it("changes the password, revokes sessions, and creates an audit log", async () => {
    const user = await createTestUser();

    const firstSession = await createTestSession(user.id);
    const secondSession = await createTestSession(user.id);

    const { token } = await createPasswordResetToken(user.id);

    const result = await resetPassword({
      token,
      password: NEW_PASSWORD,
      ipAddress: "127.0.0.1",
      userAgent: "Password reset integration test",
    });

    expect(result.success).toBe(true);
    expect(result.passwordChangedAt).toBeInstanceOf(Date);

    const updatedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
    });

    expect(updatedUser.passwordChangedAt).toBeInstanceOf(Date);

    expect(await verifyPassword(NEW_PASSWORD, updatedUser.passwordHash)).toBe(
      true,
    );

    expect(
      await verifyPassword(INITIAL_PASSWORD, updatedUser.passwordHash),
    ).toBe(false);

    const sessions = await prisma.session.findMany({
      where: {
        id: {
          in: [firstSession.id, secondSession.id],
        },
      },
      include: {
        refreshTokens: true,
      },
    });

    expect(sessions).toHaveLength(2);

    for (const session of sessions) {
      expect(session.revokedAt).toBeInstanceOf(Date);
      expect(session.revokeReason).toBe("PASSWORD_RESET");

      expect(session.refreshTokens.length).toBeGreaterThan(0);

      for (const refreshToken of session.refreshTokens) {
        expect(refreshToken.revokedAt).toBeInstanceOf(Date);
      }
    }

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        targetUserId: user.id,
        action: "PASSWORD_RESET_COMPLETED",
      },
    });

    expect(auditLog).not.toBeNull();

    expect(auditLog.targetUserId).toBe(user.id);
    expect(auditLog.createdAt).toBeInstanceOf(Date);
    expect(auditLog.metadata).toMatchObject({
      method: "PASSWORD_RESET_TOKEN",
      sessionsRevoked: true,
    });
    expect(auditLog.action).toBe("PASSWORD_RESET_COMPLETED");
    expect(auditLog.actorUserId).toBeNull();
    expect(auditLog.resource).toBe("USER");
    expect(auditLog.resourceId).toBe(user.id);
    expect(auditLog.ipAddress).toBe("127.0.0.1");
    expect(auditLog.userAgent).toBe("Password reset integration test");
  });

  it("rejects an unknown reset token without changing the password", async () => {
    const user = await createTestUser();

    await expect(
      resetPassword({
        token: "a".repeat(43),
        password: NEW_PASSWORD,
      }),
    ).rejects.toMatchObject({
      message: "Invalid or expired password reset token.",
      statusCode: 400,
    });

    const unchangedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
    });

    expect(
      await verifyPassword(INITIAL_PASSWORD, unchangedUser.passwordHash),
    ).toBe(true);

    expect(unchangedUser.passwordChangedAt).toBeNull();
  });

  it("rejects a consumed reset token", async () => {
    const user = await createTestUser();

    const { token } = await createPasswordResetToken(user.id);

    await resetPassword({
      token,
      password: NEW_PASSWORD,
    });

    await expect(
      resetPassword({
        token,
        password: "AnotherSecurePassword789!",
      }),
    ).rejects.toMatchObject({
      message: "Invalid or expired password reset token.",
      statusCode: 400,
    });
  });

  it("rejects an expired reset token without changing the password", async () => {
    const user = await createTestUser();

    const { token } = await createPasswordResetToken(user.id);

    const { createHash } = await import("node:crypto");

    const tokenHash = createHash("sha256").update(token).digest("hex");

    await prisma.passwordResetToken.update({
      where: {
        tokenHash,
      },
      data: {
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    await expect(
      resetPassword({
        token,
        password: NEW_PASSWORD,
      }),
    ).rejects.toMatchObject({
      message: "Invalid or expired password reset token.",
      statusCode: 400,
    });

    const unchangedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
    });

    expect(
      await verifyPassword(INITIAL_PASSWORD, unchangedUser.passwordHash),
    ).toBe(true);

    expect(unchangedUser.passwordChangedAt).toBeNull();
  });

  it("does not reset the password of an inactive account", async () => {
    const user = await createTestUser("SUSPENDED");

    const { token } = await createPasswordResetToken(user.id);

    await expect(
      resetPassword({
        token,
        password: NEW_PASSWORD,
      }),
    ).rejects.toMatchObject({
      message: "Unable to reset password. Request a new password reset link.",
      statusCode: 400,
    });

    const unchangedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
    });

    expect(
      await verifyPassword(INITIAL_PASSWORD, unchangedUser.passwordHash),
    ).toBe(true);

    expect(unchangedUser.passwordChangedAt).toBeNull();

    const storedToken = await prisma.passwordResetToken.findUnique({
      where: {
        tokenHash: (await import("node:crypto"))
          .createHash("sha256")
          .update(token)
          .digest("hex"),
      },
    });

    // The transaction must roll back token consumption.
    expect(storedToken.consumedAt).toBeNull();
  });

  it("rejects invalid password input", async () => {
    const user = await createTestUser();

    const { token } = await createPasswordResetToken(user.id);

    await expect(
      resetPassword({
        token,
        password: "short",
      }),
    ).rejects.toMatchObject({
      message: "Invalid password reset request.",
      statusCode: 400,
    });
  });

  it("allows only one concurrent password reset using the same token", async () => {
    const user = await createTestUser();

    const { token } = await createPasswordResetToken(user.id);

    const results = await Promise.allSettled([
      resetPassword({
        token,
        password: "ConcurrentPassword123!",
      }),
      resetPassword({
        token,
        password: "AnotherConcurrentPassword456!",
      }),
    ]);

    const successful = results.filter(
      (result) => result.status === "fulfilled",
    );

    const rejected = results.filter((result) => result.status === "rejected");

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const updatedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
    });

    const firstMatches = await verifyPassword(
      "ConcurrentPassword123!",
      updatedUser.passwordHash,
    );

    const secondMatches = await verifyPassword(
      "AnotherConcurrentPassword456!",
      updatedUser.passwordHash,
    );

    expect(firstMatches !== secondMatches).toBe(true);
    expect(updatedUser.passwordChangedAt).toBeInstanceOf(Date);
  });
});
