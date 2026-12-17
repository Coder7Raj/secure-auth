import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { withSerializableTransaction } from "../../lib/serializable-transaction.js";
import { recordAuditEvent } from "../audit/audit-log.service.js";
import { verifyPassword } from "../auth/services/password.service.js";
import { revokeAllSessionsInTransaction } from "../auth/session/session.service.js";

const deactivateAccountInputSchema = z
  .object({
    userId: z.string().uuid(),
    currentPassword: z.string().min(1).max(128),
    ipAddress: z.string().max(45).nullable().optional(),
    userAgent: z.string().max(512).nullable().optional(),
  })
  .strict();

/**
 * Deactivate the authenticated user's own account.
 *
 * The current password is verified before entering the transaction.
 * The password hash is compared again inside the transaction to
 * prevent deactivation using credentials that have since changed.
 *
 * Account status, session revocation, refresh-token revocation,
 * and audit creation are committed atomically.
 *
 * Self-reactivation is deliberately not supported.
 */
export async function deactivateOwnAccount(input) {
  const validation = deactivateAccountInputSchema.safeParse(input);

  if (!validation.success) {
    throw new AppError("Invalid account deactivation request.", 400);
  }

  const { userId, currentPassword, ipAddress, userAgent } = validation.data;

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
    throw new AppError("Unable to deactivate this account.", 400);
  }

  const passwordMatches = await verifyPassword(
    currentPassword,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new AppError("Current password is incorrect.", 400);
  }

  return withSerializableTransaction(prisma, async (tx) => {
    const currentUser = await tx.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        status: true,
        roles: {
          select: {
            role: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    if (!currentUser || currentUser.status !== "ACTIVE") {
      throw new AppError(
        "Account status changed or the account is unavailable. Please try again.",
        409,
      );
    }

    const isSuperAdmin = currentUser.roles.some(
      ({ role }) => role.name === "SUPER_ADMIN",
    );

    if (isSuperAdmin) {
      const activeSuperAdminCount = await tx.user.count({
        where: {
          status: "ACTIVE",
          roles: {
            some: {
              role: {
                name: "SUPER_ADMIN",
              },
            },
          },
        },
      });

      if (activeSuperAdminCount <= 1) {
        throw new AppError(
          "The last active SUPER_ADMIN cannot deactivate their own account.",
          409,
        );
      }
    }

    // Compare-and-set protects against concurrent password changes
    // and concurrent account status transitions.
    const updatedUser = await tx.user.updateMany({
      where: {
        id: userId,
        status: "ACTIVE",
        passwordHash: user.passwordHash,
      },
      data: {
        status: "DISABLED",
      },
    });

    if (updatedUser.count !== 1) {
      throw new AppError(
        "Account credentials or status changed. Please try again.",
        409,
      );
    }

    const sessionResult = await revokeAllSessionsInTransaction(tx, {
      userId,
      revokeReason: "ADMIN_ACTION",
    });

    await recordAuditEvent(
      {
        actorUserId: userId,
        targetUserId: userId,
        action: "USER_ACCOUNT_DEACTIVATED",
        resource: "USER",
        resourceId: userId,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
        metadata: {
          previousStatus: "ACTIVE",
          newStatus: "DISABLED",
          method: "USER_REQUEST",
          revokedSessionCount: sessionResult.revokedCount,
        },
      },
      { db: tx },
    );

    return {
      success: true,
      status: "DISABLED",
      revokedSessionCount: sessionResult.revokedCount,
    };
  });
}
