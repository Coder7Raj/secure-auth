import { verifyEmailSchema } from "../schemas/verify-email.schema.js";
import { verifyEmailToken } from "../services/email-verification.service.js";

/**
 * Handle email verification.
 *
 * Responsibilities:
 * 1. Validate the verification token.
 * 2. Execute email verification business logic.
 * 3. Return a safe HTTP response.
 * 4. Forward unexpected errors to Express error handling.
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

    const result = await verifyEmailToken(validation.data.token);

    return res.status(200).json({
      success: true,
      message: "Email address verified successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
