import { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { withSerializableTransaction } from "../../lib/serializable-transaction.js";
import { recordAuditEvent } from "../audit/audit-log.service.js";
import { revokeAllSessionsInTransaction } from "../auth/session/session.service.js";

const updateUserStatusSchema = z
  .object({
    actorUserId: z.string().uuid(),
    targetUserId: z.string().uuid(),

    status: z.enum(["ACTIVE", "SUSPENDED", "DISABLED"]),

    ipAddress: z.string().max(45).nullable().optional(),
    userAgent: z.string().max(512).nullable().optional(),
  })
  .strict();

/**
 * Change a user's account status.
 *
 * Non-active statuses revoke all existing sessions and
 * associated refresh tokens in the same transaction.
 *
 * Reactivation does not automatically create a new session.
 */
export async function updateUserStatus(input) {
  const validatedInput = updateUserStatusSchema.parse(input);

  return withSerializableTransaction(
    prisma,
    async (tx) => {
      const user = await tx.user.findUnique({
        where: {
          id: validatedInput.targetUserId,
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

      if (!user) {
        throw new AppError("User not found.", 404);
      }

      const previousStatus = user.status;

      // Compare-and-set the status to avoid silently overwriting
      // a concurrent administrative status change.
      const updated = await tx.user.updateMany({
        where: {
          id: validatedInput.targetUserId,
          status: previousStatus,
        },
        data: {
          status: validatedInput.status,
        },
      });

      if (updated.count !== 1) {
        throw new AppError(
          "User status changed concurrently. Please retry.",
          409,
        );
      }

      const isActiveSuperAdmin =
        previousStatus === "ACTIVE" &&
        user.roles.some(({ role }) => role.name === "SUPER_ADMIN");

      const isDeactivating =
        validatedInput.status === "SUSPENDED" ||
        validatedInput.status === "DISABLED";

      if (isActiveSuperAdmin && isDeactivating) {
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
            "Cannot suspend or disable the last active SUPER_ADMIN",
            409,
          );
        }
      }

      let revokedCount = 0;

      // ACTIVE accounts may authenticate again, but must establish
      // a new session. Never preserve old sessions across suspension
      // or deactivation.
      if (validatedInput.status !== "ACTIVE") {
        const revocation = await revokeAllSessionsInTransaction(tx, {
          userId: validatedInput.targetUserId,
          revokeReason: "ADMIN_ACTION",
        });

        revokedCount = revocation.revokedCount;
      }

      const statusChanged = previousStatus !== validatedInput.status;

      if (statusChanged || revokedCount > 0) {
        await recordAuditEvent(
          {
            actorUserId: validatedInput.actorUserId,
            targetUserId: validatedInput.targetUserId,
            action: "USER_STATUS_CHANGED",
            resource: "USER",
            resourceId: validatedInput.targetUserId,
            ipAddress: validatedInput.ipAddress ?? null,
            userAgent: validatedInput.userAgent ?? null,
            metadata: {
              previousStatus,
              newStatus: validatedInput.status,
              revokedSessionCount: revokedCount,
            },
          },
          { db: tx },
        );
      }

      return {
        success: true,
        // new
        userId: validatedInput.targetUserId,
        status: validatedInput.status,
        previousStatus,
        statusChanged,
        revokedSessionCount: revokedCount,
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}
