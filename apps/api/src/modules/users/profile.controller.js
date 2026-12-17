import { updateOwnProfile } from "./profile.service.js";
import { updateProfileSchema } from "./schemas/update-profile.schema.js";

export async function updateProfileController(req, res, next) {
  try {
    const validation = updateProfileSchema.safeParse(req.body);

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

    const user = await updateOwnProfile({
      ...validation.data,
      userId: req.auth.userId,
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null,
    });

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: {
        user,
      },
    });
  } catch (error) {
    return next(error);
  }
}
