import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../../../lib/prisma.js";
import { recordAuditEvent } from "../../audit/audit-log.service.js";

const TOKEN_BYTES = 32;
const TOKEN_EXPIRATION_MINUTES = 30;

function hashVerificationToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function generateVerificationToken() {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

function createVerificationFailure(message, reason, targetUserId = null) {
  const error = new Error(message);

  // Internal audit context only. Never return these properties to the client.
  error.auditReason = reason;
  error.auditTargetUserId = targetUserId;

  return error;
}

export async function createEmailVerificationToken(userId, db = prisma) {
  const token = generateVerificationToken();
  const tokenHash = hashVerificationToken(token);

  const expiresAt = new Date(Date.now() + TOKEN_EXPIRATION_MINUTES * 60 * 1000);

  await db.emailVerificationToken.updateMany({
    where: {
      userId,
      consumedAt: null,
    },
    data: {
      consumedAt: new Date(),
    },
  });

  await db.emailVerificationToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return {
    token,
    expiresAt,
  };
}

export async function verifyEmailToken(
  token,
  { ipAddress = null, userAgent = null } = {},
) {
  try {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw createVerificationFailure(
        "Invalid or expired verification token.",
        "INVALID_TOKEN_FORMAT",
      );
    }

    const tokenHash = hashVerificationToken(token);
    const now = new Date();

    return await prisma.$transaction(async (tx) => {
      const storedToken = await tx.emailVerificationToken.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          userId: true,
          expiresAt: true,
          consumedAt: true,
        },
      });

      if (!storedToken) {
        throw createVerificationFailure(
          "Invalid or expired verification token.",
          "TOKEN_NOT_FOUND",
        );
      }

      if (storedToken.consumedAt) {
        throw createVerificationFailure(
          "Invalid or expired verification token.",
          "TOKEN_ALREADY_CONSUMED",
          storedToken.userId,
        );
      }

      if (storedToken.expiresAt <= now) {
        throw createVerificationFailure(
          "Invalid or expired verification token.",
          "TOKEN_EXPIRED",
          storedToken.userId,
        );
      }

      const consumed = await tx.emailVerificationToken.updateMany({
        where: {
          id: storedToken.id,
          consumedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          consumedAt: now,
        },
      });

      if (consumed.count !== 1) {
        throw createVerificationFailure(
          "Invalid or expired verification token.",
          "TOKEN_CONSUMPTION_REJECTED",
          storedToken.userId,
        );
      }

      const activated = await tx.user.updateMany({
        where: {
          id: storedToken.userId,
          status: "PENDING_VERIFICATION",
          emailVerifiedAt: null,
        },
        data: {
          status: "ACTIVE",
          emailVerifiedAt: now,
        },
      });

      if (activated.count !== 1) {
        throw createVerificationFailure(
          "Unable to verify email address.",
          "ACCOUNT_ACTIVATION_REJECTED",
          storedToken.userId,
        );
      }

      await recordAuditEvent(
        {
          actorUserId: null,
          targetUserId: storedToken.userId,
          action: "EMAIL_VERIFICATION_COMPLETED",
          resource: "USER",
          resourceId: storedToken.userId,
          ipAddress,
          userAgent,
          metadata: {
            method: "EMAIL_VERIFICATION_TOKEN",
          },
        },
        { db: tx },
      );

      return {
        success: true,
        verifiedAt: now,
      };
    });
  } catch (error) {
    // Only audit expected verification failures.
    // Unexpected database errors should not be misclassified.
    if (!error.auditReason) {
      throw error;
    }

    // This write deliberately uses the default Prisma client,
    // not the transaction that just rolled back.
    await recordAuditEvent({
      actorUserId: null,
      targetUserId: error.auditTargetUserId,
      action: "EMAIL_VERIFICATION_FAILED",
      resource: "EMAIL_VERIFICATION_TOKEN",
      resourceId: error.auditTargetUserId,
      ipAddress,
      userAgent,
      metadata: {
        method: "EMAIL_VERIFICATION_TOKEN",
        reason: error.auditReason,
      },
    });

    throw error;
  }
}
