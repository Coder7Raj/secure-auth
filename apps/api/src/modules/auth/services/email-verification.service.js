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
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("Invalid or expired verification token.");
  }

  const tokenHash = hashVerificationToken(token);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const storedToken = await tx.emailVerificationToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        consumedAt: true,
      },
    });

    if (
      !storedToken ||
      storedToken.consumedAt ||
      storedToken.expiresAt <= now
    ) {
      throw new Error("Invalid or expired verification token.");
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
      throw new Error("Invalid or expired verification token.");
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
      throw new Error("Unable to verify email address.");
    }

    // Record audit event inside the same transaction.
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
}
