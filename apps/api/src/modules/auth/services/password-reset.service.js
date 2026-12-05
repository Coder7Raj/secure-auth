import { z } from "zod";
import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";
import { recordAuditEvent } from "../../audit/audit-log.service.js";
import { revokeAllSessionsInTransaction } from "../../auth/session/session.service.js";
import { consumePasswordResetToken } from "./password-reset-token.service.js";
import { hashPassword } from "./password.service.js";

const resetPasswordInputSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    password: z.string().min(12).max(128),

    ipAddress: z.string().max(45).nullable().optional(),
    userAgent: z.string().max(512).nullable().optional(),
  })
  .strict();

export async function resetPassword(input) {
  const validatedInput = resetPasswordInputSchema.safeParse(input);

  if (!validatedInput.success) {
    throw new AppError("Invalid password reset request.", 400);
  }

  const { token, password, ipAddress, userAgent } = validatedInput.data;

  // Perform the expensive Argon2id operation before opening
  // the database transaction.
  const passwordHash = await hashPassword(password);

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // Consume the token inside this transaction.
    // Any subsequent failure rolls back token consumption.
    const { userId } = await consumePasswordResetToken(token, tx);

    // Only active accounts may complete a password reset.
    const updatedUser = await tx.user.updateMany({
      where: {
        id: userId,
        status: "ACTIVE",
      },
      data: {
        passwordHash,
        passwordChangedAt: now,
      },
    });

    if (updatedUser.count !== 1) {
      throw new AppError(
        "Unable to reset password. Request a new password reset link.",
        400,
      );
    }

    // Revoke every active session and associated refresh token.
    await revokeAllSessionsInTransaction(tx, {
      userId,
      revokeReason: "PASSWORD_RESET",
    });

    // Record the security event.
    await recordAuditEvent(
      {
        actorUserId: null,
        targetUserId: userId,
        action: "PASSWORD_RESET_COMPLETED",
        resource: "USER",
        resourceId: userId,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
        metadata: {
          method: "PASSWORD_RESET_TOKEN",
          sessionsRevoked: true,
        },
      },
      { db: tx },
    );

    return {
      success: true,
      passwordChangedAt: now,
    };
  });
}
