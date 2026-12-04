import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";
import { recordAuditEvent } from "../../audit/audit-log.service.js";
import { createSessionInTransaction } from "../../auth/session/session.service.js";
import {
  consumeLoginAttempt,
  resetAccountThrottle,
} from "./login-throttle.service.js";
import { hashPassword, verifyPassword } from "./password.service.js";

const DUMMY_PASSWORD_HASH = await hashPassword(
  "secure-auth-dummy-password-not-used-for-authentication",
);

function createAuthError(message, statusCode = 401) {
  return new AppError(message, statusCode);
}

async function recordLoginAttempt({
  userId,
  email,
  ipAddress,
  userAgent,
  success,
  failureReason,
}) {
  await prisma.loginAttempt.create({
    data: {
      userId,
      email,
      ipAddress: ipAddress?.slice(0, 45) ?? null,
      userAgent: userAgent?.slice(0, 512) ?? null,
      success,
      failureReason,
    },
  });
}

async function recordLoginFailure({
  userId,
  ipAddress,
  userAgent,
  failureReason,
  action,
}) {
  await recordAuditEvent({
    targetUserId: userId ?? null,
    action,
    resource: userId ? "USER" : null,
    resourceId: userId ?? null,
    ipAddress,
    userAgent,
    metadata: {
      failureReason,
    },
  });
}

/**
 * Authenticate a user and create an authenticated session.
 */
export async function loginUser(
  { email, password },
  { ipAddress, userAgent } = {},
) {
  const normalizedEmail = email.trim().toLowerCase();

  // Enforce account-level and IP-level limits before password verification.
  const throttle = await consumeLoginAttempt({
    email: normalizedEmail,
    ipAddress,
  });

  if (!throttle.allowed) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((throttle.retryAt.getTime() - Date.now()) / 1000),
    );

    const error = createAuthError(
      "Too many login attempts. Please try again later.",
      429,
    );

    error.retryAfterSeconds = retryAfterSeconds;

    throw error;
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      firstName: true,
      lastName: true,
      status: true,
    },
  });

  // Verify against a dummy hash for unknown accounts to reduce
  // timing differences between unknown-email and wrong-password cases.
  const passwordMatches = await verifyPassword(
    password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );

  if (!user || !passwordMatches) {
    await recordLoginAttempt({
      userId: user?.id ?? null,
      email: normalizedEmail,
      ipAddress,
      userAgent,
      success: false,
      failureReason: "INVALID_CREDENTIALS",
    });

    await recordLoginFailure({
      userId: user?.id ?? null,
      ipAddress,
      userAgent,
      failureReason: "INVALID_CREDENTIALS",
      action: "USER_LOGIN_FAILED",
    });

    throw createAuthError("Invalid email or password.", 401);
  }

  if (user.status === "PENDING_VERIFICATION") {
    await recordLoginAttempt({
      userId: user.id,
      email: normalizedEmail,
      ipAddress,
      userAgent,
      success: false,
      failureReason: "ACCOUNT_UNVERIFIED",
    });

    await recordLoginFailure({
      userId: user.id,
      ipAddress,
      userAgent,
      failureReason: "ACCOUNT_UNVERIFIED",
      action: "USER_LOGIN_BLOCKED",
    });

    throw createAuthError("Please verify your email before logging in.", 403);
  }
  if (user.status !== "ACTIVE") {
    await recordLoginAttempt({
      userId: user.id,
      email: normalizedEmail,
      ipAddress,
      userAgent,
      success: false,
      failureReason: "ACCOUNT_UNAVAILABLE",
    });

    await recordLoginFailure({
      userId: user.id,
      ipAddress,
      userAgent,
      failureReason: "ACCOUNT_UNAVAILABLE",
      action: "USER_LOGIN_BLOCKED",
    });

    throw createAuthError("Your account is currently unavailable.", 403);
  }

  // Create session, update last login, and record successful login
  // atomically. If any operation fails, everything rolls back.
  const sessionResult = await prisma.$transaction(async (tx) => {
    const createdSession = await createSessionInTransaction(tx, {
      userId: user.id,
      ipAddress: ipAddress?.slice(0, 45) ?? null,
      userAgent: userAgent?.slice(0, 512) ?? null,
    });

    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await tx.loginAttempt.create({
      data: {
        userId: user.id,
        email: normalizedEmail,
        ipAddress: ipAddress?.slice(0, 45) ?? null,
        userAgent: userAgent?.slice(0, 512) ?? null,
        success: true,
        failureReason: null,
      },
    });

    await recordAuditEvent(
      {
        actorUserId: user.id,
        targetUserId: user.id,
        action: "USER_LOGIN",
        resource: "USER",
        resourceId: user.id,
        ipAddress,
        userAgent,
        metadata: {
          authenticationMethod: "PASSWORD",
        },
      },
      { db: tx },
    );

    return createdSession;
  });

  // Reset the account throttle only after the transaction commits.
  // Keep the IP throttle to prevent account-switching bypasses.
  await resetAccountThrottle(normalizedEmail);

  return {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
    },
    session: sessionResult.session,
    refreshToken: sessionResult.refreshToken,
  };
}
