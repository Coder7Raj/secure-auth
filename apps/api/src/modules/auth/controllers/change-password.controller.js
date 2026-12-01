import { changePasswordSchema } from "../schemas/change-password.schema.js";
import { changePassword } from "../services/change-password.service.js";

export async function changePasswordController(req, res, next) {
  try {
    const validation = changePasswordSchema.safeParse(req.body);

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

    await changePassword({
      ...validation.data,
      userId: req.auth.userId,
      currentSessionId: req.auth.sessionId,
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null,
    });

    return res.status(200).json({
      success: true,
      message: "Password changed successfully.",
    });
  } catch (error) {
    return next(error);
  }
}
