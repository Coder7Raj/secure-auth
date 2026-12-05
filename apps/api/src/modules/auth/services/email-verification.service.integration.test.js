import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../email/email.service.js", () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue({
    messageId: "email_test_123",
  }),
}));

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");

if (
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.port !== "5540" ||
  databaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Integration tests require secure_auth_test on localhost:5540",
  );
}

const testEmailPrefix = "verification-integration-";

let prisma;
let registerUser;
let createEmailVerificationToken;
let verifyEmailToken;

function createRegistrationInput(overrides = {}) {
  return {
    email: `${testEmailPrefix}${crypto.randomUUID()}@example.com`,
    password: "StrongPassword123!",
    firstName: "Verification",
    lastName: "Integration",
    ...overrides,
  };
}

async function createPendingUser() {
  const input = createRegistrationInput();
  const user = await registerUser(input);

  return user;
}

async function createTokenForUser(userId) {
  return createEmailVerificationToken(userId);
}

beforeAll(async () => {
  const prismaModule = await import("../../../lib/prisma.js");
  const registrationModule = await import("./register.service.js");
  const verificationModule = await import("./email-verification.service.js");

  prisma = prismaModule.prisma;
  registerUser = registrationModule.registerUser;
  createEmailVerificationToken =
    verificationModule.createEmailVerificationToken;
  verifyEmailToken = verificationModule.verifyEmailToken;

  await prisma.$connect();
});

afterAll(async () => {
  if (!prisma) {
    return;
  }

  const users = await prisma.user.findMany({
    where: {
      email: {
        startsWith: testEmailPrefix,
      },
    },
    select: {
      id: true,
    },
  });

  const userIds = users.map((user) => user.id);

  if (userIds.length > 0) {
    await prisma.emailVerificationToken.deleteMany({
      where: {
        userId: {
          in: userIds,
        },
      },
    });

    await prisma.auditLog.deleteMany({
      where: {
        targetUserId: {
          in: userIds,
        },
      },
    });

    await prisma.user.deleteMany({
      where: {
        id: {
          in: userIds,
        },
      },
    });
  }

  await prisma.$disconnect();
});

async function findFailedVerificationAudit(userId, reason) {
  const auditLogs = await prisma.auditLog.findMany({
    where: {
      action: "EMAIL_VERIFICATION_FAILED",
      targetUserId: userId,
    },
  });

  return auditLogs.find((log) => log.metadata?.reason === reason);
}

describe("email verification service integration", () => {
  it("verifies a valid token and activates the user", async () => {
    const user = await createPendingUser();
    const { token } = await createTokenForUser(user.id);

    const result = await verifyEmailToken(token);

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: {
        id: user.id,
      },
    });

    const storedToken = await prisma.emailVerificationToken.findUnique({
      where: {
        tokenHash: (await import("node:crypto"))
          .createHash("sha256")
          .update(token)
          .digest("hex"),
      },
    });

    expect(result.success).toBe(true);
    expect(result.verifiedAt).toBeInstanceOf(Date);

    expect(storedUser.status).toBe("ACTIVE");
    expect(storedUser.emailVerifiedAt).toBeInstanceOf(Date);

    expect(storedToken.consumedAt).toBeInstanceOf(Date);
    const auditLog = await prisma.auditLog.findFirst({
      where: {
        targetUserId: user.id,
        action: "EMAIL_VERIFICATION_COMPLETED",
      },
    });

    expect(auditLog).not.toBeNull();
    expect(auditLog.actorUserId).toBeNull();
    expect(auditLog.targetUserId).toBe(user.id);
    expect(auditLog.resource).toBe("USER");
    expect(auditLog.resourceId).toBe(user.id);
    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
    });
    expect(auditLog.metadata).not.toHaveProperty("token");
    expect(auditLog.metadata).not.toHaveProperty("tokenHash");
  });

  it("rejects an invalid token and records a failure audit event", async () => {
    await expect(verifyEmailToken("A".repeat(43))).rejects.toThrow(
      "Invalid or expired verification token.",
    );

    const auditLog = await findFailedVerificationAudit(null, "TOKEN_NOT_FOUND");

    expect(auditLog).not.toBeNull();
    expect(auditLog.actorUserId).toBeNull();
    expect(auditLog.targetUserId).toBeNull();
    expect(auditLog.action).toBe("EMAIL_VERIFICATION_FAILED");
    expect(auditLog.resource).toBe("EMAIL_VERIFICATION_TOKEN");
    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
      reason: "TOKEN_NOT_FOUND",
    });
  });

  it("rejects an invalid token and records a failure audit event", async () => {
    await expect(verifyEmailToken("A".repeat(43))).rejects.toThrow(
      "Invalid or expired verification token.",
    );

    const auditLog = await findFailedVerificationAudit(null, "TOKEN_NOT_FOUND");

    expect(auditLog).not.toBeNull();
    expect(auditLog.actorUserId).toBeNull();
    expect(auditLog.targetUserId).toBeNull();
    expect(auditLog.action).toBe("EMAIL_VERIFICATION_FAILED");
    expect(auditLog.resource).toBe("EMAIL_VERIFICATION_TOKEN");

    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
      reason: "TOKEN_NOT_FOUND",
    });

    // Ensure sensitive token data is never stored in audit metadata.
    expect(auditLog.metadata).not.toHaveProperty("token");
    expect(auditLog.metadata).not.toHaveProperty("tokenHash");
  });

  it("rejects an expired token", async () => {
    const user = await createPendingUser();
    const { token } = await createTokenForUser(user.id);

    const tokenHash = (await import("node:crypto"))
      .createHash("sha256")
      .update(token)
      .digest("hex");

    await prisma.emailVerificationToken.update({
      where: {
        tokenHash,
      },
      data: {
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    await expect(verifyEmailToken(token)).rejects.toThrow(
      "Invalid or expired verification token.",
    );

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: {
        id: user.id,
      },
    });

    expect(storedUser.status).toBe("PENDING_VERIFICATION");
    expect(storedUser.emailVerifiedAt).toBeNull();

    const auditLog = await findFailedVerificationAudit(
      user.id,
      "TOKEN_EXPIRED",
    );

    expect(auditLog).not.toBeNull();
    expect(auditLog.targetUserId).toBe(user.id);
    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
      reason: "TOKEN_EXPIRED",
    });
  });

  it("rejects reuse of a consumed token", async () => {
    const user = await createPendingUser();
    const { token } = await createTokenForUser(user.id);

    await verifyEmailToken(token);

    await expect(verifyEmailToken(token)).rejects.toThrow(
      "Invalid or expired verification token.",
    );

    const auditLog = await findFailedVerificationAudit(
      user.id,
      "TOKEN_ALREADY_CONSUMED",
    );

    expect(auditLog).not.toBeNull();
    expect(auditLog.metadata).toMatchObject({
      reason: "TOKEN_ALREADY_CONSUMED",
    });
  });

  it("does not allow two concurrent requests to verify the same token", async () => {
    const user = await createPendingUser();
    const { token } = await createTokenForUser(user.id);

    const results = await Promise.allSettled([
      verifyEmailToken(token),
      verifyEmailToken(token),
    ]);

    const successfulResults = results.filter(
      (result) => result.status === "fulfilled",
    );

    const failedResults = results.filter(
      (result) => result.status === "rejected",
    );

    expect(successfulResults).toHaveLength(1);
    expect(failedResults).toHaveLength(1);

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: {
        id: user.id,
      },
    });

    expect(storedUser.status).toBe("ACTIVE");
    expect(storedUser.emailVerifiedAt).toBeInstanceOf(Date);

    const successAuditCount = await prisma.auditLog.count({
      where: {
        targetUserId: user.id,
        action: "EMAIL_VERIFICATION_COMPLETED",
      },
    });

    const failureAuditCount = await prisma.auditLog.count({
      where: {
        targetUserId: user.id,
        action: "EMAIL_VERIFICATION_FAILED",
      },
    });

    expect(successAuditCount).toBe(1);
    expect(failureAuditCount).toBe(1);
  });

  it("rolls back token consumption when account activation fails", async () => {
    const user = await createPendingUser();
    const { token } = await createTokenForUser(user.id);

    // Change the account status so activation cannot succeed.
    await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        status: "DISABLED",
      },
    });

    await expect(verifyEmailToken(token)).rejects.toThrow(
      "Unable to verify email address.",
    );

    const tokenHash = (await import("node:crypto"))
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const storedToken = await prisma.emailVerificationToken.findUniqueOrThrow({
      where: {
        tokenHash,
      },
    });

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: {
        id: user.id,
      },
    });

    // The transaction must roll back the token consumption.
    expect(storedToken.consumedAt).toBeNull();
    expect(storedUser.status).toBe("DISABLED");
    expect(storedUser.emailVerifiedAt).toBeNull();

    const auditLog = await findFailedVerificationAudit(
      user.id,
      "ACCOUNT_ACTIVATION_REJECTED",
    );

    expect(auditLog).not.toBeNull();
    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
      reason: "ACCOUNT_ACTIVATION_REJECTED",
    });
  });
});
