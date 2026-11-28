import { createHash, randomUUID } from "node:crypto";

import { prisma } from "../../../lib/prisma.js";

const WINDOW_SECONDS = 15 * 60;

const LIMITS = {
  account: 5,
  ip: 20,
};

function hashKey(value) {
  return createHash("sha256").update(value).digest("hex");
}

function createThrottleKey(type, value) {
  return `${type}:${hashKey(value)}`;
}

async function incrementCounter(tx, key) {
  const id = randomUUID();

  const rows = await tx.$queryRaw`
    INSERT INTO login_throttles (
      id,
      "key",
      attempts,
      "expiresAt",
      "createdAt",
      "updatedAt"
    )
    VALUES (
      ${id}::uuid,
      ${key},
      1,
      NOW() + (${WINDOW_SECONDS} * INTERVAL '1 second'),
      NOW(),
      NOW()
    )
    ON CONFLICT ("key")
    DO UPDATE SET
      attempts = CASE
        WHEN login_throttles."expiresAt" <= NOW() THEN 1
        ELSE login_throttles.attempts + 1
      END,
      "expiresAt" = CASE
        WHEN login_throttles."expiresAt" <= NOW()
        THEN EXCLUDED."expiresAt"
        ELSE login_throttles."expiresAt"
      END,
      "updatedAt" = NOW()
    RETURNING attempts, "expiresAt"
  `;

  return rows[0];
}

export async function consumeLoginAttempt({ email, ipAddress }) {
  if (!email || !ipAddress) {
    throw new Error("Email and IP address are required for throttling.");
  }

  const accountKey = createThrottleKey("account", email.trim().toLowerCase());

  const ipKey = createThrottleKey("ip", ipAddress);

  return prisma.$transaction(async (tx) => {
    const account = await incrementCounter(tx, accountKey);
    const ip = await incrementCounter(tx, ipKey);

    const blockedUntil = [];

    if (account.attempts > LIMITS.account) {
      blockedUntil.push(account.expiresAt.getTime());
    }

    if (ip.attempts > LIMITS.ip) {
      blockedUntil.push(ip.expiresAt.getTime());
    }

    const allowed = blockedUntil.length === 0;

    return {
      allowed,
      retryAt: allowed ? null : new Date(Math.max(...blockedUntil)),
    };
  });
}

export async function resetAccountThrottle(email) {
  const accountKey = createThrottleKey("account", email.trim().toLowerCase());

  await prisma.loginThrottle.deleteMany({
    where: { key: accountKey },
  });
}

export async function resetIpThrottle(ipAddress) {
  const ipKey = createThrottleKey("ip", ipAddress);

  await prisma.loginThrottle.deleteMany({
    where: { key: ipKey },
  });
}
