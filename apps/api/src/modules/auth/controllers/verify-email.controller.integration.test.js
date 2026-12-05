import { createHash, randomUUID } from "node:crypto";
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
const { createEmailVerificationToken } =
  await import("../services/email-verification.service.js");

const emailPrefix = "verify-email-http-test-";

describe("POST /api/v1/auth/verify-email", () => {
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
      firstName: "Verify",
      lastName: "Integration",
    };

    const user = await registerUser(input);
    const { token } = await createEmailVerificationToken(user.id);

    return { user, token };
  }

  it("should verify a valid token and activate the account", async () => {
    const { user, token } = await createPendingUser();

    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({ token })
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe("Email address verified successfully.");
    expect(response.body.data.verifiedAt).toBeDefined();

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });

    expect(storedUser.status).toBe("ACTIVE");
    expect(storedUser.emailVerifiedAt).toBeInstanceOf(Date);

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        targetUserId: user.id,
        action: "EMAIL_VERIFICATION_COMPLETED",
      },
    });

    expect(auditLog).not.toBeNull();
    expect(auditLog.ipAddress).toBeTruthy();
    expect(auditLog.resourceId).toBe(user.id);
    expect(auditLog.metadata).toMatchObject({
      method: "EMAIL_VERIFICATION_TOKEN",
    });
  });

  it("should reject an invalid verification token", async () => {
    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({ token: randomUUID().replaceAll("-", "").padEnd(43, "A") })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe(
      "Invalid or expired verification token.",
    );
  });

  it("should reject an expired verification token", async () => {
    const { user, token } = await createPendingUser();

    const tokenHash = createHash("sha256").update(token).digest("hex");

    await prisma.emailVerificationToken.update({
      where: { tokenHash },
      data: {
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({ token })
      .expect(400);

    expect(response.body.success).toBe(false);

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });

    expect(storedUser.status).toBe("PENDING_VERIFICATION");
    expect(storedUser.emailVerifiedAt).toBeNull();
  });

  it("should reject reuse of an already consumed token", async () => {
    const { token } = await createPendingUser();

    await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({ token })
      .expect(200);

    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({ token })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe(
      "Invalid or expired verification token.",
    );
  });

  it("should reject requests with a missing token", async () => {
    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({})
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Validation failed.");
  });

  it("should reject malformed token formats", async () => {
    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({ token: "invalid-token" })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Validation failed.");
  });

  it("should reject unexpected request properties", async () => {
    const response = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", "http://localhost:5173")
      .send({
        token: "A".repeat(43),
        email: "unexpected@example.com",
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Validation failed.");
  });
});
