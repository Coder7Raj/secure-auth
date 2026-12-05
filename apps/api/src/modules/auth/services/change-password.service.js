import { z } from "zod";
import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";
import { recordAuditEvent } from "../../audit/audit-log.service.js";
import { revokeOtherSessionsForPasswordChange } from "../../auth/session/session.service.js";
import { hashPassword, verifyPassword } from "./password.service.js";

const changePasswordInputSchema = z
  .object({
    userId: z.string().uuid(),
    currentSessionId: z.string().uuid(),
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128),
    ipAddress: z.string().max(45).nullable().optional(),
    userAgent: z.string().max(512).nullable().optional(),
  })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    path: ["newPassword"],
  });

export async function changePassword(input) {
  const validation = changePasswordInputSchema.safeParse(input);

  if (!validation.success) {
    throw new AppError("Invalid password change request.", 400);
  }

  const {
    userId,
    currentSessionId,
    currentPassword,
    newPassword,
    ipAddress,
    userAgent,
  } = validation.data;

  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      status: "ACTIVE",
    },
    select: {
      id: true,
      passwordHash: true,
    },
  });

  if (!user) {
    throw new AppError("Unable to change password.", 400);
  }

  const passwordMatches = await verifyPassword(
    currentPassword,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new AppError("Current password is incorrect.", 400);
  }

  const passwordHash = await hashPassword(newPassword);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // Confirm the password hash has not changed since verification.
    const updatedUser = await tx.user.updateMany({
      where: {
        id: userId,
        status: "ACTIVE",
        passwordHash: user.passwordHash,
      },
      data: {
        passwordHash,
        passwordChangedAt: now,
      },
    });

    if (updatedUser.count !== 1) {
      throw new AppError(
        "Password has changed or the account is unavailable. Please try again.",
        409,
      );
    }

    const sessionResult = await revokeOtherSessionsForPasswordChange(tx, {
      userId,
      currentSessionId,
    });

    await recordAuditEvent(
      {
        actorUserId: userId,
        targetUserId: userId,
        action: "PASSWORD_CHANGED",
        resource: "USER",
        resourceId: userId,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
        metadata: {
          method: "AUTHENTICATED_PASSWORD_CHANGE",
          sessionsRevoked: true,
          revokedSessionCount: sessionResult.revokedCount,
        },
      },
      { db: tx },
    );

    return {
      success: true,
      passwordChangedAt: now,
      revokedSessionCount: sessionResult.revokedCount,
    };
  });
}
