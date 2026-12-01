import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env.js";

/**
 * Shared rate-limit response handler.
 */
function rateLimitHandler(req, res) {
  const resetTime = req.rateLimit?.resetTime;

  if (resetTime instanceof Date) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((resetTime.getTime() - Date.now()) / 1000),
    );

    res.set("Retry-After", String(retryAfterSeconds));
  }

  return res.status(429).json({
    success: false,
    message: "Too many requests. Please try again later.",
  });
}

/**
 * Creates a configurable rate limiter.
 *
 * skipInTest defaults to true so normal application
 * integration tests do not share rate-limit counters.
 */
export function createRateLimiter({
  windowMs,
  limit,
  skipSuccessfulRequests = false,
  skipInTest = true,
}) {
  return rateLimit({
    windowMs,
    limit,

    standardHeaders: "draft-8",
    legacyHeaders: false,

    skipSuccessfulRequests,

    skip: () => skipInTest && env.NODE_ENV === "test",

    handler: rateLimitHandler,
  });
}

/**
 * Login: only failed attempts consume the allowance.
 */
export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
});

/**
 * Registration: all attempts consume the allowance.
 */
export const registerRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
});

/**
 * Refresh: all attempts consume the allowance.
 */
export const refreshRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
});

/**
 * Email verification: all attempts consume the allowance.
 *
 * A dedicated limiter reduces automated token-guessing attempts.
 */
export const verifyEmailRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
});

/**
 * Verification email resend: all attempts consume the allowance.
 */
export const resendVerificationRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 3,
});

/**
 * Forgot password: limit automated reset requests.
 */
export const forgotPasswordRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
});

/**
 * Password reset: limit attempts to redeem reset tokens.
 */
export const resetPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
});
