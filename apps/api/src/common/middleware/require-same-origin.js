import { env } from "../../config/env.js";
import { AppError } from "../errors/app-error.js";

const allowedOrigin = new URL(env.CLIENT_URL).origin;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Protect cookie-authenticated state-changing requests
 * against cross-origin request forgery.
 */
export function requireSameOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const requestOrigin = req.get("Origin");

  if (!requestOrigin || requestOrigin !== allowedOrigin) {
    return next(new AppError("Invalid or missing request origin", 403));
  }

  return next();
}
