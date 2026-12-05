import { AppError } from "../../../common/errors/app-error.js";

import { verifyEmailSchema } from "../schemas/verify-email.schema.js";
import { verifyEmailToken } from "../services/email-verification.service.js";

/**
 * Handle email verification.
 *
 * Responsibilities:
 * 1. Validate the verification token.
 * 2. Execute email verification business logic.
 * 3. Return a safe HTTP response.
 * 4. Map expected verification failures to client errors.
 * 5. Forward unexpected errors to Express error handling.
 */
export async function verifyEmailController(req, res, next) {
  try {
    const validation = verifyEmailSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const result = await verifyEmailToken(validation.data.token, {
      ipAddress: req.ip?.slice(0, 45) ?? null,
      userAgent: req.get?.("user-agent")?.slice(0, 512) ?? null,
    });

    return res.status(200).json({
      success: true,
      message: "Email address verified successfully.",
      data: {
        verifiedAt: result.verifiedAt,
      },
    });
  } catch (error) {
    if (error.message === "Invalid or expired verification token.") {
      return next(new AppError("Invalid or expired verification token.", 400));
    }

    if (error.message === "Unable to verify email address.") {
      return next(new AppError("Unable to verify email address.", 409));
    }

    return next(error);
  }
}
