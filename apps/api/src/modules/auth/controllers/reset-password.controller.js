import { resetPasswordSchema } from "../schemas/reset-password.schema.js";
import { resetPassword } from "../services/password-reset.service.js";

/**
 * Handle password-reset requests.
 */
export async function resetPasswordController(req, res, next) {
  try {
    const validation = resetPasswordSchema.safeParse(req.body);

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

    await resetPassword({
      ...validation.data,
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null,
    });

    return res.status(200).json({
      success: true,
      message:
        "Password has been reset successfully. Please log in with your new password.",
    });
  } catch (error) {
    return next(error);
  }
}
