import { forgotPasswordSchema } from "../schemas/forgot-password.schema.js";
import { forgotPassword } from "../services/forgot-password.service.js";

/**
 * Handle forgot-password requests.
 */
export async function forgotPasswordController(req, res, next) {
  try {
    const validation = forgotPasswordSchema.safeParse(req.body);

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

    await forgotPassword(validation.data.email);

    return res.status(200).json({
      success: true,
      message:
        "If an account exists with that email, a password reset link will be sent.",
    });
  } catch (error) {
    return next(error);
  }
}
