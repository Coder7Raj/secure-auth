import { resendVerificationSchema } from "../schemas/resend-verification.schema.js";
import { resendVerificationEmail } from "../services/resend-verification.service.js";

/**
 * Handle verification email resend requests.
 */
export async function resendVerificationController(req, res, next) {
  try {
    const validation = resendVerificationSchema.safeParse(req.body);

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

    await resendVerificationEmail(validation.data.email, {
      ipAddress: req.ip?.slice(0, 45) ?? null,
      userAgent: req.get("user-agent")?.slice(0, 512) ?? null,
    });

    return res.status(200).json({
      success: true,
      message:
        "If an account requires verification, a verification email will be sent.",
    });
  } catch (error) {
    return next(error);
  }
}
