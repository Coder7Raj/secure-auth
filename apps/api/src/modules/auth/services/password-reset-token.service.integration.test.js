import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TEST_EMAIL_PREFIX = "password-reset-token-test-";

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

const { createPasswordResetToken, consumePasswordResetToken } =
  await import("./password-reset-token.service.js");

const { AppError } = await import("../../../common/errors/app-error.js");

const createdUserIds = [];

async function createTestUser() {
  const user = await prisma.user.create({
    data: {
      email: `${TEST_EMAIL_PREFIX}${randomUUID()}@example.com`,
      passwordHash: "integration-test-password-hash",
      status: "ACTIVE",
    },
  });

  createdUserIds.push(user.id);

  return user;
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function createUnknownToken() {
  return randomBytes(32).toString("base64url");
}

beforeAll(async () => {
  // Ensure the test database is reachable.
  await prisma.$connect();
});

afterAll(async () => {
  if (createdUserIds.length > 0) {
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

describe("Password reset token service integration", () => {
  describe("createPasswordResetToken", () => {
    it("creates a 43-character Base64URL token and stores only its SHA-256 hash", async () => {
      const user = await createTestUser();

      const { token, expiresAt } = await createPasswordResetToken(user.id);

      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const storedToken = await prisma.passwordResetToken.findUnique({
        where: {
          tokenHash: hashToken(token),
        },
      });

      expect(storedToken).not.toBeNull();
      expect(storedToken.userId).toBe(user.id);
      expect(storedToken.tokenHash).toBe(hashToken(token));
      expect(storedToken.tokenHash).not.toBe(token);
      expect(storedToken.consumedAt).toBeNull();

      expect(expiresAt).toBeInstanceOf(Date);

      const expirationDifference = expiresAt.getTime() - Date.now();

      expect(expirationDifference).toBeGreaterThan(14 * 60 * 1000);
      expect(expirationDifference).toBeLessThanOrEqual(15 * 60 * 1000);

      expect(storedToken.expiresAt.getTime()).toBe(expiresAt.getTime());
    });

    it("invalidates previous unused reset tokens when creating a new token", async () => {
      const user = await createTestUser();

      const first = await createPasswordResetToken(user.id);
      const second = await createPasswordResetToken(user.id);

      const firstStoredToken = await prisma.passwordResetToken.findUnique({
        where: {
          tokenHash: hashToken(first.token),
        },
      });

      const secondStoredToken = await prisma.passwordResetToken.findUnique({
        where: {
          tokenHash: hashToken(second.token),
        },
      });

      expect(firstStoredToken.consumedAt).toBeInstanceOf(Date);
      expect(secondStoredToken.consumedAt).toBeNull();

      await expect(
        consumePasswordResetToken(first.token),
      ).rejects.toMatchObject({
        message: "Invalid or expired password reset token.",
        statusCode: 400,
      });
    });
  });

  describe("consumePasswordResetToken", () => {
    it("consumes a valid token and returns its user ID", async () => {
      const user = await createTestUser();

      const { token } = await createPasswordResetToken(user.id);

      const result = await consumePasswordResetToken(token);

      expect(result.userId).toBe(user.id);
      expect(result.consumedAt).toBeInstanceOf(Date);

      const storedToken = await prisma.passwordResetToken.findUnique({
        where: {
          tokenHash: hashToken(token),
        },
      });

      expect(storedToken.consumedAt).toBeInstanceOf(Date);
    });

    it("rejects a token that has already been consumed", async () => {
      const user = await createTestUser();

      const { token } = await createPasswordResetToken(user.id);

      await consumePasswordResetToken(token);

      await expect(consumePasswordResetToken(token)).rejects.toMatchObject({
        message: "Invalid or expired password reset token.",
        statusCode: 400,
      });
    });

    it("rejects an expired token", async () => {
      const user = await createTestUser();

      const { token } = await createPasswordResetToken(user.id);

      await prisma.passwordResetToken.update({
        where: {
          tokenHash: hashToken(token),
        },
        data: {
          expiresAt: new Date(Date.now() - 1000),
        },
      });

      await expect(consumePasswordResetToken(token)).rejects.toMatchObject({
        message: "Invalid or expired password reset token.",
        statusCode: 400,
      });

      const storedToken = await prisma.passwordResetToken.findUnique({
        where: {
          tokenHash: hashToken(token),
        },
      });

      expect(storedToken.consumedAt).toBeNull();
    });

    it("rejects an unknown token", async () => {
      const token = createUnknownToken();

      await expect(consumePasswordResetToken(token)).rejects.toBeInstanceOf(
        AppError,
      );
    });

    it("rejects malformed tokens before database lookup", async () => {
      const malformedTokens = [
        "",
        "short-token",
        "a".repeat(42),
        "a".repeat(44),
        "!".repeat(43),
        "a".repeat(42) + "!",
      ];

      for (const token of malformedTokens) {
        await expect(consumePasswordResetToken(token)).rejects.toMatchObject({
          message: "Invalid or expired password reset token.",
          statusCode: 400,
        });
      }
    });

    it("allows only one successful consumption under concurrent requests", async () => {
      const user = await createTestUser();

      const { token } = await createPasswordResetToken(user.id);

      const results = await Promise.allSettled([
        consumePasswordResetToken(token),
        consumePasswordResetToken(token),
      ]);

      const successfulResults = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejectedResults = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successfulResults).toHaveLength(1);
      expect(rejectedResults).toHaveLength(1);

      expect(rejectedResults[0].reason).toMatchObject({
        message: "Invalid or expired password reset token.",
        statusCode: 400,
      });

      const storedToken = await prisma.passwordResetToken.findUnique({
        where: {
          tokenHash: hashToken(token),
        },
      });

      expect(storedToken.consumedAt).toBeInstanceOf(Date);
    });
  });
});
