import { z } from "zod";
// import { updateUserStatus } from "./admin.service.js";
import { updateUserStatus } from "../users/user-status.service.js";

const userIdSchema = z.object({
  userId: z.string().uuid(),
});

export async function updateUserStatusController(req, res, next) {
  try {
    const paramsValidation = userIdSchema.safeParse(req.params);

    if (!paramsValidation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
    }

    const result = await updateUserStatus({
      actorUserId: req.auth.userId,
      targetUserId: paramsValidation.data.userId,
      status: req.body?.status,
      ipAddress: req.ip?.slice(0, 45) ?? null,
      userAgent: req.get("user-agent")?.slice(0, 512) ?? null,
    });

    return res.status(200).json({
      success: true,
      message: "User status updated successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
