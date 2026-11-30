import { createHash, randomBytes } from "node:crypto";

import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";

const TOKEN_BYTES = 32;
const TOKEN_EXPIRATION_MINUTES = 15;

function hashPasswordResetToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function generatePasswordResetToken() {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export async function createPasswordResetToken(userId, db = prisma) {
  const token = generatePasswordResetToken();
  const tokenHash = hashPasswordResetToken(token);

  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + TOKEN_EXPIRATION_MINUTES * 60 * 1000,
  );

  // Invalidate previous unused reset tokens.
  await db.passwordResetToken.updateMany({
    where: {
      userId,
      consumedAt: null,
    },
    data: {
      consumedAt: now,
    },
  });

  await db.passwordResetToken.create({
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

export async function consumePasswordResetToken(token, db = prisma) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new AppError("Invalid or expired password reset token.", 400);
  }

  const tokenHash = hashPasswordResetToken(token);
  const now = new Date();

  const storedToken = await db.passwordResetToken.findUnique({
    where: {
      tokenHash,
    },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      consumedAt: true,
    },
  });

  if (!storedToken || storedToken.consumedAt || storedToken.expiresAt <= now) {
    throw new AppError("Invalid or expired password reset token.", 400);
  }

  const consumed = await db.passwordResetToken.updateMany({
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
    throw new AppError("Invalid or expired password reset token.", 400);
  }

  return {
    userId: storedToken.userId,
    consumedAt: now,
  };
}
