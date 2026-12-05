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

const testEmailPrefix = "resend-integration-";

let prisma;
let registerUser;
let resendVerificationEmail;
let sendVerificationEmail;

function createRegistrationInput() {
  return {
    email: `${testEmailPrefix}${crypto.randomUUID()}@example.com`,
    password: "StrongPassword123!",
    firstName: "Resend",
    lastName: "Integration",
  };
}

beforeAll(async () => {
  const prismaModule = await import("../../../lib/prisma.js");
  const registrationModule = await import("./register.service.js");
  const resendModule = await import("./resend-verification.service.js");
  const emailModule = await import("../../email/email.service.js");

  prisma = prismaModule.prisma;
  registerUser = registrationModule.registerUser;
  resendVerificationEmail = resendModule.resendVerificationEmail;
  sendVerificationEmail = emailModule.sendVerificationEmail;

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

describe("resendVerificationEmail integration", () => {
  it("sends a new verification email for a pending account", async () => {
    const input = createRegistrationInput();
    const user = await registerUser(input);

    sendVerificationEmail.mockClear();

    await resendVerificationEmail(input.email);

    expect(sendVerificationEmail).toHaveBeenCalledOnce();

    expect(sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: input.email,
        firstName: input.firstName,
        verificationUrl: expect.stringContaining("/verify-email?token="),
      }),
    );

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        targetUserId: user.id,
        action: "EMAIL_VERIFICATION_RESENT",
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
    expect(auditLog.metadata).not.toHaveProperty("email");
    expect(auditLog.metadata).not.toHaveProperty("token");
    expect(auditLog.metadata).not.toHaveProperty("tokenHash");
  });

  it("does not send an email for an unknown account", async () => {
    const email = `${testEmailPrefix}${crypto.randomUUID()}@example.com`;

    await resendVerificationEmail(email);

    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("does not send an email for an already verified account", async () => {
    const input = createRegistrationInput();
    const user = await registerUser(input);

    await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
    });

    sendVerificationEmail.mockClear();

    await resendVerificationEmail(input.email);

    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("invalidates the previous token when resending verification", async () => {
    const input = createRegistrationInput();
    const user = await registerUser(input);

    const previousToken = await prisma.emailVerificationToken.findFirstOrThrow({
      where: {
        userId: user.id,
        consumedAt: null,
      },
    });

    sendVerificationEmail.mockClear();

    await resendVerificationEmail(input.email);

    const updatedPreviousToken =
      await prisma.emailVerificationToken.findUniqueOrThrow({
        where: {
          id: previousToken.id,
        },
      });

    expect(updatedPreviousToken.consumedAt).toBeInstanceOf(Date);
    expect(sendVerificationEmail).toHaveBeenCalledOnce();
  });

  it("creates a new usable token when resending verification", async () => {
    const input = createRegistrationInput();
    const user = await registerUser(input);

    sendVerificationEmail.mockClear();

    await resendVerificationEmail(input.email);

    const activeTokens = await prisma.emailVerificationToken.findMany({
      where: {
        userId: user.id,
        consumedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    expect(activeTokens).toHaveLength(1);

    const emailArguments = sendVerificationEmail.mock.calls[0][0];
    const verificationUrl = new URL(emailArguments.verificationUrl);
    const newToken = verificationUrl.searchParams.get("token");

    expect(newToken).toBeTruthy();
    expect(newToken).toHaveLength(43);
  });

  it("audits email provider failures and preserves the new token", async () => {
    const input = createRegistrationInput();
    const user = await registerUser(input);

    sendVerificationEmail.mockClear();

    sendVerificationEmail.mockRejectedValueOnce(
      new Error("Failed to send verification email."),
    );

    await expect(resendVerificationEmail(input.email)).rejects.toThrow(
      "Failed to send verification email.",
    );

    const activeTokens = await prisma.emailVerificationToken.findMany({
      where: {
        userId: user.id,
        consumedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    expect(activeTokens).toHaveLength(1);

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        targetUserId: user.id,
        action: "EMAIL_VERIFICATION_RESEND_FAILED",
      },
    });

    expect(auditLog).not.toBeNull();
    expect(auditLog.actorUserId).toBeNull();
    expect(auditLog.targetUserId).toBe(user.id);
    expect(auditLog.resource).toBe("USER");
    expect(auditLog.resourceId).toBe(user.id);

    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
      reason: "EMAIL_PROVIDER_FAILURE",
    });

    expect(auditLog.metadata).not.toHaveProperty("email");
    expect(auditLog.metadata).not.toHaveProperty("token");
    expect(auditLog.metadata).not.toHaveProperty("tokenHash");
  });
});
