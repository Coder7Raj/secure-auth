import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, sendPasswordResetEmail, createPasswordResetToken } = vi.hoisted(
  () => ({
    prisma: {
      $transaction: vi.fn(),
    },
    sendPasswordResetEmail: vi.fn(),
    createPasswordResetToken: vi.fn(),
  }),
);

vi.mock("../../../lib/prisma.js", () => ({ prisma }));

vi.mock("../../../modules/email/email.service.js", () => ({
  sendPasswordResetEmail,
}));

vi.mock("./password-reset-token.service.js", () => ({
  createPasswordResetToken,
}));

vi.mock("../../../config/env.js", () => ({
  env: {
    CLIENT_URL: "http://localhost:5173",
  },
}));

import { forgotPassword } from "./forgot-password.service.js";

describe("forgotPassword", () => {
  const email = "user@example.com";
  const user = {
    id: "user-123",
    email,
    firstName: "Test",
    status: "ACTIVE",
  };

  const tx = {
    user: {
      findUnique: vi.fn(),
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();

    prisma.$transaction.mockImplementation((callback) => callback(tx));

    tx.user.findUnique.mockResolvedValue(user);

    createPasswordResetToken.mockResolvedValue({
      token: "a".repeat(43),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    sendPasswordResetEmail.mockResolvedValue({
      messageId: "email_test_123",
    });
  });

  it("creates a reset token and sends an email for an active account", async () => {
    await forgotPassword(email);

    expect(tx.user.findUnique).toHaveBeenCalledWith({
      where: { email },
      select: {
        id: true,
        email: true,
        firstName: true,
        status: true,
      },
    });

    expect(createPasswordResetToken).toHaveBeenCalledWith(user.id, tx);

    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);

    const emailArguments = sendPasswordResetEmail.mock.calls[0][0];

    expect(emailArguments.to).toBe(email);
    expect(emailArguments.firstName).toBe("Test");

    const resetUrl = new URL(emailArguments.resetUrl);

    expect(resetUrl.pathname).toBe("/reset-password");
    expect(resetUrl.searchParams.get("token")).toBe("a".repeat(43));
  });

  it("does not create a token or send an email for an unknown account", async () => {
    tx.user.findUnique.mockResolvedValue(null);

    await expect(forgotPassword(email)).resolves.toBeUndefined();

    expect(createPasswordResetToken).not.toHaveBeenCalled();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it.each(["PENDING_VERIFICATION", "SUSPENDED", "DISABLED"])(
    "does not send an email for a %s account",
    async (status) => {
      tx.user.findUnique.mockResolvedValue({
        ...user,
        status,
      });

      await expect(forgotPassword(email)).resolves.toBeUndefined();

      expect(createPasswordResetToken).not.toHaveBeenCalled();
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    },
  );

  it("propagates email provider errors", async () => {
    const providerError = new Error("Email provider unavailable");

    sendPasswordResetEmail.mockRejectedValue(providerError);

    await expect(forgotPassword(email)).rejects.toBe(providerError);
  });

  it("does not send an email if the database transaction fails", async () => {
    const databaseError = new Error("Database unavailable");

    prisma.$transaction.mockRejectedValue(databaseError);

    await expect(forgotPassword(email)).rejects.toBe(databaseError);

    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });
});
