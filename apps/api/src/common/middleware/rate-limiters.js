import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env.js";

/**
 * Shared rate-limit response handler.
 *
 * Returns a consistent API response when a client
 * exceeds its configured request limit.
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
 * Login rate limiter.
 *
 * Only failed login attempts consume the allowance.
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,

  standardHeaders: "draft-8",
  legacyHeaders: false,

  skipSuccessfulRequests: true,

  skip: () => env.NODE_ENV === "test",

  handler: rateLimitHandler,
});

/**
 * Registration rate limiter.
 *
 * All registration attempts consume the allowance.
 */
export const registerRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,

  standardHeaders: "draft-8",
  legacyHeaders: false,

  skip: () => env.NODE_ENV === "test",

  handler: rateLimitHandler,
});

/**
 * Refresh-token rate limiter.
 *
 * All refresh requests consume the allowance.
 */
export const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,

  standardHeaders: "draft-8",
  legacyHeaders: false,

  skip: () => env.NODE_ENV === "test",

  handler: rateLimitHandler,
});
