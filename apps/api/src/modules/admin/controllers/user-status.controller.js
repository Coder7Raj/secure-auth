import { z } from "zod";
import { AppError } from "../../../common/errors/app-error.js";
import { updateUserStatus } from "../../users/user-status.service.js";

const paramsSchema = z
  .object({
    userId: z.string().uuid(),
  })
  .strict();

const bodySchema = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED", "DISABLED"]),
  })
  .strict();

/**
 * Update a user's account status.
 *
 * The actor ID comes exclusively from the authenticated request.
 */
export async function updateUserStatusController(req, res, next) {
  try {
    const paramsResult = paramsSchema.safeParse(req.params);
    const bodyResult = bodySchema.safeParse(req.body);

    if (!paramsResult.success || !bodyResult.success) {
      throw new AppError("Invalid request parameters or body.", 400);
    }

    const result = await updateUserStatus({
      actorUserId: req.auth.userId,
      targetUserId: paramsResult.data.userId,
      status: bodyResult.data.status,
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null,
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
