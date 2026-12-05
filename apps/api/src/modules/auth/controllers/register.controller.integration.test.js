import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Keep route integration tests independent from the external email provider.
vi.mock("../../email/email.service.js", () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue({
    messageId: "email_test_123",
  }),
}));

// Protect the dedicated integration-test database.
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

const emailPrefix = "register-http-test-";

describe("POST /api/v1/auth/register", () => {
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
      await prisma.auditLog.deleteMany({
        where: {
          targetUserId: {
            in: userIds,
          },
        },
      });

      await prisma.emailVerificationToken.deleteMany({
        where: {
          userId: {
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

  function createInput(overrides = {}) {
    return {
      email: `${emailPrefix}${randomUUID()}@example.com`,
      password: "StrongPassword123!",
      firstName: "HTTP",
      lastName: "Integration",
      ...overrides,
    };
  }

  it("should register a user successfully", async () => {
    const input = createInput();

    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .set("User-Agent", "secure-auth-registration-test")
      .send(input);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    expect(response.body.data.user).toMatchObject({
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      status: "PENDING_VERIFICATION",
    });

    expect(response.body.data.user).not.toHaveProperty("passwordHash");

    const userId = response.body.data.user.id;

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        targetUserId: userId,
        action: "USER_REGISTERED",
      },
    });

    expect(auditLog).not.toBeNull();
    expect(auditLog.actorUserId).toBeNull();
    expect(auditLog.resourceId).toBe(userId);
    expect(auditLog.userAgent).toBe("secure-auth-registration-test");
    expect(auditLog.metadata).toMatchObject({
      method: "SELF_SERVICE",
    });
  });

  it("should persist a valid Argon2id password hash", async () => {
    const input = createInput();

    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send(input)
      .expect(201);

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: { email: input.email },
    });

    expect(storedUser.passwordHash).not.toBe(input.password);

    expect(await argon2.verify(storedUser.passwordHash, input.password)).toBe(
      true,
    );
  });

  it("should reject duplicate email addresses", async () => {
    const input = createInput();

    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send(input)
      .expect(201);

    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send(input)
      .expect(409);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe(
      "An account with this email already exists",
    );
  });

  it("should reject invalid email addresses", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send(createInput({ email: "invalid-email" }))
      .expect(400);

    expect(response.body.success).toBe(false);
  });

  it("should reject short passwords", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send(createInput({ password: "short" }))
      .expect(400);

    expect(response.body.success).toBe(false);
  });

  it("should reject attempts to assign privileged roles", async () => {
    const input = createInput();

    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({
        ...input,
        role: "ADMIN",
      })
      .expect(400);

    const storedUser = await prisma.user.findUnique({
      where: { email: input.email },
    });

    expect(storedUser).toBeNull();
  });

  it("should reject requests with missing required fields", async () => {
    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({
        email: "missing-password@example.com",
      })
      .expect(400);
  });
});
