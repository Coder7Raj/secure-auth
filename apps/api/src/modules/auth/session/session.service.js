import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "../../../config/env.js";
import { prisma } from "../../../lib/prisma.js";
import {
  generateRefreshToken,
  hashRefreshToken,
} from "../../../lib/refresh-token.js";
import { recordAuditEvent } from "../../audit/audit-log.service.js";

import { AppError } from "../../../common/errors/app-error.js";

const sessionInputSchema = z.object({
  userId: z.string().uuid(),

  ipAddress: z.string().max(45).nullable().optional(),

  userAgent: z.string().max(512).nullable().optional(),

  deviceName: z.string().max(150).nullable().optional(),
});

const listActiveSessionsInputSchema = z.object({
  userId: z.string().uuid(),
});

const revokeSessionInputSchema = z.object({
  userId: z.string().uuid(),
  sessionId: z.string().uuid(),
  revokeReason: z
    .enum(["USER_LOGOUT", "ADMIN_ACTION", "SECURITY_EVENT"])
    .default("USER_LOGOUT"),
  auditAction: z
    .enum(["USER_LOGOUT", "SESSION_REVOKED"])
    .default("SESSION_REVOKED"),
  ipAddress: z.string().max(45).nullable().optional(),
  userAgent: z.string().max(512).nullable().optional(),
});

const revokeOtherSessionsInputSchema = z.object({
  userId: z.string().uuid(),
  currentSessionId: z.string().uuid(),
  ipAddress: z.string().max(45).nullable().optional(),
  userAgent: z.string().max(512).nullable().optional(),
});

const revokeAllSessionsInputSchema = z.object({
  userId: z.string().uuid(),
  revokeReason: z
    .enum(["USER_LOGOUT", "ADMIN_ACTION", "SECURITY_EVENT", "PASSWORD_RESET"])
    .default("USER_LOGOUT"),
});

/**
 * List all currently active sessions belonging to a user.
 *
 * Revoked sessions, expired sessions, and sessions belonging
 * to inactive users are excluded.
 *
 * Refresh tokens and token hashes are never returned.
 */
export async function listActiveSessions(input) {
  const validatedInput = listActiveSessionsInputSchema.parse(input);

  const now = new Date();

  const sessions = await prisma.session.findMany({
    where: {
      userId: validatedInput.userId,
      revokedAt: null,
      expiresAt: {
        gt: now,
      },
      user: {
        is: {
          status: "ACTIVE",
        },
      },
    },

    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      deviceName: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
    },

    orderBy: {
      lastSeenAt: "desc",
    },
  });

  return sessions;
}

/**
 * Revoke a specific session belonging to a user.
 *
 * Session revocation and refresh-token revocation
 * are performed atomically.
 *
 * Repeated revocation is idempotent.
 */
export async function revokeSession(input) {
  const validatedInput = revokeSessionInputSchema.parse(input);

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const session = await tx.session.findFirst({
      where: {
        id: validatedInput.sessionId,
        userId: validatedInput.userId,
      },
      select: {
        id: true,
        revokedAt: true,
      },
    });

    // Do not reveal whether another user's session exists.
    if (!session) {
      return {
        success: false,
      };
    }

    // Preserve the original revocation information.
    if (session.revokedAt) {
      await tx.refreshToken.updateMany({
        where: {
          sessionId: session.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return {
        success: true,
        alreadyRevoked: true,
      };
    }

    const revoked = await tx.session.updateMany({
      where: {
        id: session.id,
        userId: validatedInput.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
        revokeReason: validatedInput.revokeReason,
      },
    });

    // Another request may have revoked the session first.
    if (revoked.count !== 1) {
      return {
        success: true,
        alreadyRevoked: true,
      };
    }

    await tx.refreshToken.updateMany({
      where: {
        sessionId: session.id,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    await recordAuditEvent(
      {
        actorUserId: validatedInput.userId,
        targetUserId: validatedInput.userId,
        action: validatedInput.auditAction,
        resource: "SESSION",
        resourceId: session.id,
        ipAddress: validatedInput.ipAddress ?? null,
        userAgent: validatedInput.userAgent ?? null,
        metadata: {
          revokeReason: validatedInput.revokeReason,
        },
      },
      { db: tx },
    );

    return {
      success: true,
      alreadyRevoked: false,
    };
  });
}

export async function revokeOtherSessions(input) {
  const validatedInput = revokeOtherSessionsInputSchema.parse(input);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // Verify that the current session belongs to the user
    // and is still active.
    const currentSession = await tx.session.findFirst({
      where: {
        id: validatedInput.currentSessionId,
        user: {
          is: {
            status: "ACTIVE",
          },
        },
        userId: validatedInput.userId,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      select: {
        id: true,
      },
    });

    if (!currentSession) {
      return {
        success: false,
        revokedCount: 0,
      };
    }

    // Find every other active, non-expired session.
    const otherSessions = await tx.session.findMany({
      where: {
        userId: validatedInput.userId,
        id: {
          not: validatedInput.currentSessionId,
        },
        user: {
          is: {
            status: "ACTIVE",
          },
        },
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      select: {
        id: true,
      },
    });

    if (otherSessions.length === 0) {
      return {
        success: true,
        revokedCount: 0,
      };
    }

    const sessionIds = otherSessions.map((session) => session.id);

    // Revoke the other sessions.
    const revokedSessions = await tx.session.updateMany({
      where: {
        id: {
          in: sessionIds,
        },
        userId: validatedInput.userId,
        user: {
          is: {
            status: "ACTIVE",
          },
        },
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        revokedAt: now,
        revokeReason: "USER_LOGOUT",
      },
    });

    // Revoke refresh tokens associated with those sessions.
    await tx.refreshToken.updateMany({
      where: {
        sessionId: {
          in: sessionIds,
        },
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    if (revokedSessions.count > 0) {
      await recordAuditEvent(
        {
          actorUserId: validatedInput.userId,
          targetUserId: validatedInput.userId,
          action: "OTHER_SESSIONS_REVOKED",
          resource: "SESSION",
          ipAddress: validatedInput.ipAddress ?? null,
          userAgent: validatedInput.userAgent ?? null,
          metadata: {
            revokedCount: revokedSessions.count,
            preservedSessionId: validatedInput.currentSessionId,
          },
        },
        { db: tx },
      );
    }

    return {
      success: true,
      revokedCount: revokedSessions.count,
    };
  });
}

const changePasswordSessionsInputSchema = z.object({
  userId: z.string().uuid(),
  currentSessionId: z.string().uuid(),
});

/**
 * Revoke every other active session while preserving
 * the session used for the current password change.
 *
 * Must be called inside an existing Prisma transaction.
 */
export async function revokeOtherSessionsForPasswordChange(tx, input) {
  const validatedInput = changePasswordSessionsInputSchema.parse(input);
  const now = new Date();

  const currentSession = await tx.session.findFirst({
    where: {
      id: validatedInput.currentSessionId,
      user: {
        is: {
          status: "ACTIVE",
        },
      },
      userId: validatedInput.userId,
      revokedAt: null,
      expiresAt: {
        gt: now,
      },
    },
    select: {
      id: true,
    },
  });

  if (!currentSession) {
    throw new AppError("Invalid or expired session.", 401);
  }

  const otherSessions = await tx.session.findMany({
    where: {
      userId: validatedInput.userId,
      id: {
        not: validatedInput.currentSessionId,
      },
      user: {
        is: {
          status: "ACTIVE",
        },
      },
      revokedAt: null,
      expiresAt: {
        gt: now,
      },
    },
    select: {
      id: true,
    },
  });

  if (otherSessions.length === 0) {
    return {
      success: true,
      revokedCount: 0,
    };
  }

  const sessionIds = otherSessions.map((session) => session.id);

  const revokedSessions = await tx.session.updateMany({
    where: {
      id: {
        in: sessionIds,
      },
      user: {
        is: {
          status: "ACTIVE",
        },
      },
      userId: validatedInput.userId,
      revokedAt: null,
      expiresAt: {
        gt: now,
      },
    },
    data: {
      revokedAt: now,
      revokeReason: "PASSWORD_CHANGE",
    },
  });

  await tx.refreshToken.updateMany({
    where: {
      sessionId: {
        in: sessionIds,
      },
      revokedAt: null,
    },
    data: {
      revokedAt: now,
    },
  });

  return {
    success: true,
    revokedCount: revokedSessions.count,
  };
}

/**
 * Revoke all sessions and associated refresh tokens
 * using an existing Prisma transaction.
 *
 * This function does not create its own transaction.
 */
export async function revokeAllSessionsInTransaction(tx, input) {
  const validatedInput = revokeAllSessionsInputSchema.parse(input);
  const now = new Date();

  const sessions = await tx.session.findMany({
    where: {
      userId: validatedInput.userId,
      revokedAt: null,
    },
    select: {
      id: true,
    },
  });

  if (sessions.length === 0) {
    return {
      success: true,
      revokedCount: 0,
    };
  }

  const sessionIds = sessions.map((session) => session.id);

  const revokedSessions = await tx.session.updateMany({
    where: {
      id: {
        in: sessionIds,
      },
      userId: validatedInput.userId,
      revokedAt: null,
    },
    data: {
      revokedAt: now,
      revokeReason: validatedInput.revokeReason,
    },
  });

  await tx.refreshToken.updateMany({
    where: {
      sessionId: {
        in: sessionIds,
      },
      revokedAt: null,
    },
    data: {
      revokedAt: now,
    },
  });

  return {
    success: true,
    revokedCount: revokedSessions.count,
  };
}

/**
 * Revoke all sessions belonging to a user.
 *
 * Public wrapper that creates its own transaction.
 */
export async function revokeAllSessions(input) {
  return prisma.$transaction((tx) => revokeAllSessionsInTransaction(tx, input));
}

/**
 * Calculate the absolute session expiration.
 */
function calculateSessionExpiration(now) {
  const expiresAt = new Date(now);

  expiresAt.setUTCDate(expiresAt.getUTCDate() + env.SESSION_MAX_AGE_DAYS);

  return expiresAt;
}

/**
 * Create a new authenticated session and its initial refresh token.
 *
 * The session and refresh-token records are created atomically.
 */
// export async function createSession(input) {
//   const validatedInput = sessionInputSchema.parse(input);

//   const now = new Date();
//   const sessionId = randomUUID();
//   const familyId = randomUUID();

//   const expiresAt = calculateSessionExpiration(now);

//   const { token, tokenHash } = generateRefreshToken();

//   const session = await prisma.$transaction(async (tx) => {
//     const createdSession = await tx.session.create({
//       data: {
//         id: sessionId,
//         userId: validatedInput.userId,

//         ipAddress: validatedInput.ipAddress ?? null,
//         userAgent: validatedInput.userAgent ?? null,
//         deviceName: validatedInput.deviceName ?? null,

//         createdAt: now,
//         lastSeenAt: now,
//         expiresAt,
//       },
//       select: {
//         id: true,
//         userId: true,
//         ipAddress: true,
//         userAgent: true,
//         deviceName: true,
//         createdAt: true,
//         lastSeenAt: true,
//         expiresAt: true,
//         revokedAt: true,
//       },
//     });

//     await tx.refreshToken.create({
//       data: {
//         sessionId: createdSession.id,
//         tokenHash,
//         familyId,
//         createdAt: now,
//         expiresAt,
//       },
//     });

//     return createdSession;
//   });

//   return {
//     session,
//     refreshToken: token,
//   };
// }

/**
 * Create a session and its initial refresh token
 * using an existing Prisma transaction.
 *
 * The caller is responsible for committing or rolling back
 * the transaction.
 */
export async function createSessionInTransaction(tx, input) {
  const validatedInput = sessionInputSchema.parse(input);

  const user = await tx.user.findFirst({
    where: {
      id: validatedInput.userId,
      status: "ACTIVE",
    },
    select: {
      id: true,
    },
  });

  if (!user) {
    throw new AppError("User account is not active.", 403);
  }

  const now = new Date();
  const sessionId = randomUUID();
  const familyId = randomUUID();

  const expiresAt = calculateSessionExpiration(now);

  const { token, tokenHash } = generateRefreshToken();

  const createdSession = await tx.session.create({
    data: {
      id: sessionId,
      userId: validatedInput.userId,

      ipAddress: validatedInput.ipAddress ?? null,
      userAgent: validatedInput.userAgent ?? null,
      deviceName: validatedInput.deviceName ?? null,

      createdAt: now,
      lastSeenAt: now,
      expiresAt,
    },
    select: {
      id: true,
      userId: true,
      ipAddress: true,
      userAgent: true,
      deviceName: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
      revokedAt: true,
    },
  });

  await tx.refreshToken.create({
    data: {
      sessionId: createdSession.id,
      tokenHash,
      familyId,
      createdAt: now,
      expiresAt,
    },
  });

  return {
    session: createdSession,
    refreshToken: token,
  };
}

/**
 * Create a new authenticated session and its initial refresh token.
 *
 * Public wrapper that creates its own transaction.
 */
export async function createSession(input) {
  return prisma.$transaction((tx) => createSessionInTransaction(tx, input));
}

/**
 * Record refresh-token reuse and its resulting security action.
 *
 * Audit writes share the transaction with session revocation.
 * Raw tokens and token hashes are never recorded.
 */
async function recordRefreshTokenReuseAudit(
  tx,
  { session, ipAddress, userAgent, sessionRevoked, revokedTokenCount },
) {
  // Only the transaction that first revokes the session records the reuse-detection incident.
  if (!sessionRevoked) {
    return;
  }

  const metadata = {
    revokeReason: "REFRESH_TOKEN_REUSE",
    revokedTokenCount,
  };

  await recordAuditEvent(
    {
      actorUserId: session.userId,
      targetUserId: session.userId,
      action: "REFRESH_TOKEN_REUSE_DETECTED",
      resource: "SESSION",
      resourceId: session.id,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      metadata: {
        ...metadata,
        sessionRevoked: true,
      },
    },
    { db: tx },
  );

  await recordAuditEvent(
    {
      actorUserId: session.userId,
      targetUserId: session.userId,
      action: "SESSION_REVOKED",
      resource: "SESSION",
      resourceId: session.id,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      metadata,
    },
    { db: tx },
  );
}

/**
 * Rotate an existing refresh token.
 *
 * A consumed token triggers session-wide revocation.
 * A successful rotation preserves the original session
 * expiration and refresh-token family.
 */
export async function rotateRefreshToken({
  token,
  ipAddress = null,
  userAgent = null,
}) {
  const tokenHash = hashRefreshToken(token);
  const now = new Date();

  // Find the presented token and its associated records.
  const storedToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      session: {
        include: {
          user: {
            select: {
              id: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!storedToken) {
    throw new Error("Invalid refresh token");
  }

  const session = storedToken.session;

  // Reuse detection: a previously consumed token
  // indicates possible refresh-token compromise.
  if (storedToken.consumedAt) {
    await prisma.$transaction(async (tx) => {
      const revokedSession = await tx.session.updateMany({
        where: {
          id: session.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokeReason: "REFRESH_TOKEN_REUSE",
        },
      });

      const revokedTokens = await tx.refreshToken.updateMany({
        where: {
          sessionId: session.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      await recordRefreshTokenReuseAudit(tx, {
        session,
        ipAddress,
        userAgent,
        sessionRevoked: revokedSession.count === 1,
        revokedTokenCount: revokedTokens.count,
      });
    });

    throw new Error("Refresh token reuse detected");
  }

  // Reject invalid or inactive sessions.
  if (
    storedToken.revokedAt ||
    storedToken.expiresAt <= now ||
    session.revokedAt ||
    session.expiresAt <= now ||
    session.user.status !== "ACTIVE"
  ) {
    throw new Error("Invalid refresh token");
  }

  // Generate the replacement token before the transaction.
  const replacement = generateRefreshToken();

  const result = await prisma.$transaction(async (tx) => {
    // Atomically consume the existing refresh token.
    const consumed = await tx.refreshToken.updateMany({
      where: {
        id: storedToken.id,
        consumedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        consumedAt: now,
      },
    });

    if (consumed.count !== 1) {
      const currentToken = await tx.refreshToken.findUnique({
        where: {
          id: storedToken.id,
        },
      });

      if (currentToken?.consumedAt) {
        const revokedSession = await tx.session.updateMany({
          where: {
            id: session.id,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokeReason: "REFRESH_TOKEN_REUSE",
          },
        });

        const revokedTokens = await tx.refreshToken.updateMany({
          where: {
            sessionId: session.id,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
          },
        });

        await recordRefreshTokenReuseAudit(tx, {
          session,
          ipAddress,
          userAgent,
          sessionRevoked: revokedSession.count === 1,
          revokedTokenCount: revokedTokens.count,
        });

        return { status: "reuse" };
      }

      return { status: "invalid" };
    }

    // Confirm that the session and associated user are still active.
    const sessionUpdate = await tx.session.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
        user: {
          is: {
            status: "ACTIVE",
          },
        },
      },
      data: {
        lastSeenAt: now,
      },
    });

    if (sessionUpdate.count !== 1) {
      // Throwing rolls back the token consumption too.
      throw new Error("SESSION_NO_LONGER_ACTIVE");
    }

    // Create the replacement using the original
    // session expiration and token family.
    await tx.refreshToken.create({
      data: {
        sessionId: session.id,
        tokenHash: replacement.tokenHash,
        familyId: storedToken.familyId,
        createdAt: now,
        expiresAt: session.expiresAt,
      },
    });

    return { status: "rotated" };
  });

  if (result.status === "reuse") {
    throw new Error("Refresh token reuse detected");
  }

  if (result.status !== "rotated") {
    throw new Error("Invalid refresh token");
  }

  return {
    refreshToken: replacement.token,
    session: {
      id: session.id,
      userId: session.userId,
      expiresAt: session.expiresAt,
    },
  };
}
