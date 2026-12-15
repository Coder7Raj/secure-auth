// import { z } from "zod";
import { listUsersSchema } from "./schemas/list-users.schema.js";

import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
// import { recordAuditEvent } from "../audit/audit-log.service.js";
// import { revokeAllSessionsInTransaction } from "../auth/session/session.service.js";

// const updateUserStatusSchema = z
//   .object({
//     actorUserId: z.string().uuid(),
//     targetUserId: z.string().uuid(),
//     status: z.enum(["ACTIVE", "SUSPENDED", "DISABLED"]),
//     ipAddress: z.string().max(45).nullable().optional(),
//     userAgent: z.string().max(512).nullable().optional(),
//   })
//   .strict();

/**
 * Update a user's account status.
 *
 * - Uses a transaction to keep status changes, session revocation,
 *   and audit logging consistent.
 * - Revokes all active sessions when suspending or disabling a user.
 * - Does not restore previously revoked sessions when reactivating.
 *
 * @param {object} input
 */
// export async function updateUserStatus(input) {
//   const validation = updateUserStatusSchema.safeParse(input);

//   if (!validation.success) {
//     throw new AppError("Invalid user status update input.", 400);
//   }

//   const { actorUserId, targetUserId, status, ipAddress, userAgent } =
//     validation.data;

//   return prisma.$transaction(async (tx) => {
//     const targetUser = await tx.user.findUnique({
//       where: { id: targetUserId },
//       select: {
//         id: true,
//         status: true,
//       },
//     });

//     if (!targetUser) {
//       throw new AppError("User not found.", 404);
//     }

//     const previousStatus = targetUser.status;

//     if (previousStatus === status) {
//       return {
//         userId: targetUser.id,
//         previousStatus,
//         status,
//         statusChanged: false,
//         revokedSessionCount: 0,
//       };
//     }

//     // Compare-and-set prevents overwriting a concurrent status change.
//     const updateResult = await tx.user.updateMany({
//       where: {
//         id: targetUser.id,
//         status: previousStatus,
//       },
//       data: {
//         status,
//       },
//     });

//     if (updateResult.count !== 1) {
//       throw new AppError(
//         "User status changed concurrently. Please retry.",
//         409,
//       );
//     }

//     let revokedSessionCount = 0;

//     if (status === "SUSPENDED" || status === "DISABLED") {
//       const revocationResult = await revokeAllSessionsInTransaction(tx, {
//         userId: targetUser.id,
//         revokeReason: "ADMIN_ACTION",
//       });

//       revokedSessionCount = revocationResult.revokedCount;
//     }

//     await recordAuditEvent(
//       {
//         actorUserId,
//         targetUserId: targetUser.id,
//         action: "USER_STATUS_CHANGED",
//         resource: "USER",
//         resourceId: targetUser.id,
//         ipAddress: ipAddress ?? null,
//         userAgent: userAgent ?? null,
//         metadata: {
//           previousStatus,
//           newStatus: status,
//           revokedSessionCount,
//         },
//       },
//       { db: tx },
//     );

//     return {
//       userId: targetUser.id,
//       previousStatus,
//       status,
//       statusChanged: true,
//       revokedSessionCount,
//     };
//   });
// }

export async function listUsers(input) {
  const validation = listUsersSchema.safeParse(input);

  if (!validation.success) {
    throw new AppError("Invalid user list parameters.", 400);
  }

  const { page, limit, status, search, sortBy, sortOrder } = validation.data;

  const where = {
    ...(status && { status }),

    ...(search && {
      OR: [
        {
          email: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          firstName: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          lastName: {
            contains: search,
            mode: "insensitive",
          },
        },
      ],
    }),
  };

  const [users, totalItems] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: {
        [sortBy]: sortOrder,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    }),

    prisma.user.count({ where }),
  ]);

  const totalPages = Math.ceil(totalItems / limit);

  return {
    users,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}
