vi.mock("../../audit/audit-log.service.js", () => ({
  recordAuditEvent: vi.fn(),
}));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordAuditEvent } from "../../audit/audit-log.service.js";

vi.mock("../../../lib/prisma.js", () => ({
  prisma: {
    user: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("./password.service.js", () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
}));

vi.mock("../../auth/session/session.service.js", () => ({
  revokeOtherSessionsForPasswordChange: vi.fn(),
}));

import { prisma } from "../../../lib/prisma.js";
import { revokeOtherSessionsForPasswordChange } from "../../auth/session/session.service.js";
import { changePassword } from "./change-password.service.js";
import { hashPassword, verifyPassword } from "./password.service.js";

const userId = "11111111-1111-4111-8111-111111111111";
const currentSessionId = "22222222-2222-4222-8222-222222222222";

const currentPassword = "CurrentPassword123!";
const newPassword = "NewPassword456!";

const oldPasswordHash = "argon2-old-password-hash";
const newPasswordHash = "argon2-new-password-hash";

const input = {
  userId,
  currentSessionId,
  currentPassword,
  newPassword,
  ipAddress: "127.0.0.1",
  userAgent: "Vitest Test Agent",
};

const tx = {
  user: {
    updateMany: vi.fn(),
  },

  auditLog: {
    create: vi.fn(),
  },
};

describe("changePassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    prisma.user.findFirst.mockResolvedValue({
      id: userId,
      passwordHash: oldPasswordHash,
    });

    verifyPassword.mockResolvedValue(true);
    hashPassword.mockResolvedValue(newPasswordHash);

    tx.user.updateMany.mockResolvedValue({ count: 1 });

    recordAuditEvent.mockResolvedValue({
      id: "audit-log-id",
    });

    revokeOtherSessionsForPasswordChange.mockResolvedValue({
      success: true,
      revokedCount: 2,
    });

    prisma.$transaction.mockImplementation(async (callback) => {
      return callback(tx);
    });
  });

  it("changes the password and records an audit event", async () => {
    const result = await changePassword(input);

    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: {
        id: userId,
        status: "ACTIVE",
      },
      select: {
        id: true,
        passwordHash: true,
      },
    });

    expect(verifyPassword).toHaveBeenCalledWith(
      currentPassword,
      oldPasswordHash,
    );

    expect(hashPassword).toHaveBeenCalledWith(newPassword);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: userId,
        status: "ACTIVE",
        passwordHash: oldPasswordHash,
      },
      data: {
        passwordHash: newPasswordHash,
        passwordChangedAt: expect.any(Date),
      },
    });

    expect(revokeOtherSessionsForPasswordChange).toHaveBeenCalledWith(tx, {
      userId,
      currentSessionId,
    });

    expect(recordAuditEvent).toHaveBeenCalledWith(
      {
        actorUserId: userId,
        targetUserId: userId,
        action: "PASSWORD_CHANGED",
        resource: "USER",
        resourceId: userId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        metadata: {
          method: "AUTHENTICATED_PASSWORD_CHANGE",
          sessionsRevoked: true,
          revokedSessionCount: 2,
        },
      },
      { db: tx },
    );

    expect(result).toEqual({
      success: true,
      passwordChangedAt: expect.any(Date),
      revokedSessionCount: 2,
    });
  });

  it("rejects when the user does not exist or is not active", async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(changePassword(input)).rejects.toMatchObject({
      message: "Unable to change password.",
      statusCode: 400,
    });

    expect(verifyPassword).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects an incorrect current password", async () => {
    verifyPassword.mockResolvedValue(false);

    await expect(changePassword(input)).rejects.toMatchObject({
      message: "Current password is incorrect.",
      statusCode: 400,
    });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects when the password was changed concurrently", async () => {
    tx.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(changePassword(input)).rejects.toMatchObject({
      message:
        "Password has changed or the account is unavailable. Please try again.",
      statusCode: 409,
    });

    expect(revokeOtherSessionsForPasswordChange).not.toHaveBeenCalled();

    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it("does not complete the operation when session revocation fails", async () => {
    revokeOtherSessionsForPasswordChange.mockRejectedValue(
      new Error("Session revocation failed"),
    );

    await expect(changePassword(input)).rejects.toThrow(
      "Session revocation failed",
    );

    expect(tx.user.updateMany).toHaveBeenCalledTimes(1);
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });

  it("does not accept invalid service input", async () => {
    await expect(
      changePassword({
        ...input,
        userId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({
      message: "Invalid password change request.",
      statusCode: 400,
    });

    expect(prisma.user.findFirst).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects when the new password equals the current password", async () => {
    await expect(
      changePassword({
        ...input,
        newPassword: currentPassword,
      }),
    ).rejects.toMatchObject({
      message: "Invalid password change request.",
      statusCode: 400,
    });

    expect(prisma.user.findFirst).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("stores null IP address and user agent when they are not provided", async () => {
    await changePassword({
      userId,
      currentSessionId,
      currentPassword,
      newPassword,
    });

    expect(recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        ipAddress: null,
        userAgent: null,
      }),
      { db: tx },
    );
  });

  it("propagates audit failures so the password transaction can roll back", async () => {
    recordAuditEvent.mockRejectedValue(new Error("Audit persistence failed"));

    await expect(changePassword(input)).rejects.toThrow(
      "Audit persistence failed",
    );

    expect(tx.user.updateMany).toHaveBeenCalledTimes(1);

    expect(revokeOtherSessionsForPasswordChange).toHaveBeenCalledWith(tx, {
      userId,
      currentSessionId,
    });

    expect(recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PASSWORD_CHANGED",
        resource: "USER",
        resourceId: userId,
      }),
      { db: tx },
    );
  });
});
