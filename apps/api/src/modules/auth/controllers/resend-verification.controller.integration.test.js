import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../email/email.service.js", () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue({
    messageId: "email_test_123",
  }),
}));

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

const { default: app } = await import("../../../app.js");
const { prisma } = await import("../../../lib/prisma.js");
const { registerUser } = await import("../services/register.service.js");
const { sendVerificationEmail } = await import("../../email/email.service.js");

const emailPrefix = "resend-email-http-test-";

describe("POST /api/v1/auth/resend-verification", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: {
        email: {
          startsWith: emailPrefix,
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

  async function createPendingUser() {
    const input = {
      email: `${emailPrefix}${randomUUID()}@example.com`,
      password: "StrongPassword123!",
      firstName: "Resend",
      lastName: "Integration",
    };

    const user = await registerUser(input);

    return { user, input };
  }

  function resend(email) {
    return request(app)
      .post("/api/v1/auth/resend-verification")
      .set("Origin", "http://localhost:5173")
      .set("User-Agent", "secure-auth-integration-test")
      .send({ email });
  }

  it("should return success and send an email for a pending account", async () => {
    const { user, input } = await createPendingUser();

    sendVerificationEmail.mockClear();

    const response = await resend(input.email).expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe(
      "If an account requires verification, a verification email will be sent.",
    );

    expect(sendVerificationEmail).toHaveBeenCalledOnce();
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: input.email,
        firstName: input.firstName,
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
    expect(auditLog.userAgent).toBe("secure-auth-integration-test");
    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
    });
    expect(auditLog.metadata).not.toHaveProperty("email");
    expect(auditLog.metadata).not.toHaveProperty("token");
    expect(auditLog.metadata).not.toHaveProperty("tokenHash");
  });

  it("should return the same successful response for an unknown email", async () => {
    const email = `${emailPrefix}${randomUUID()}@example.com`;

    sendVerificationEmail.mockClear();

    const response = await resend(email).expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe(
      "If an account requires verification, a verification email will be sent.",
    );

    expect(sendVerificationEmail).not.toHaveBeenCalled();

    const auditLogs = await prisma.auditLog.findMany({
      where: {
        action: "EMAIL_VERIFICATION_RESENT",
        targetUserId: null,
      },
    });

    expect(auditLogs).toHaveLength(0);
  });

  it("should return the same successful response for an already verified account", async () => {
    const { user, input } = await createPendingUser();

    await prisma.user.update({
      where: { id: user.id },
      data: {
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
    });

    sendVerificationEmail.mockClear();

    const response = await resend(input.email).expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe(
      "If an account requires verification, a verification email will be sent.",
    );

    expect(sendVerificationEmail).not.toHaveBeenCalled();

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        targetUserId: user.id,
        action: "EMAIL_VERIFICATION_RESENT",
      },
    });

    expect(auditLog).toBeNull();
  });

  it("should reject an invalid email address", async () => {
    const response = await resend("invalid-email").expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Validation failed.");
  });

  it("should reject requests with missing email", async () => {
    const response = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("Origin", "http://localhost:5173")
      .send({})
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Validation failed.");
  });

  it("should reject unexpected request properties", async () => {
    const response = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("Origin", "http://localhost:5173")
      .send({
        email: "valid@example.com",
        role: "ADMIN",
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Validation failed.");
  });
});
