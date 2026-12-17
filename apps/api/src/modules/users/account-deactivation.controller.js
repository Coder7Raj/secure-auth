import {
  ACCESS_COOKIE_CLEAR_OPTIONS,
  COOKIE_NAMES,
  REFRESH_COOKIE_CLEAR_OPTIONS,
} from "../../config/cookies.js";

import { deactivateOwnAccount } from "./account-deactivation.service.js";

export async function deactivateAccountController(req, res, next) {
  try {
    const result = await deactivateOwnAccount({
      userId: req.auth.userId,
      currentPassword: req.body?.currentPassword,
      ipAddress: req.ip?.slice(0, 45) ?? null,
      userAgent: req.get("user-agent")?.slice(0, 512) ?? null,
    });

    // Clear cookies only after the deactivation transaction commits.
    res.clearCookie(COOKIE_NAMES.ACCESS_TOKEN, ACCESS_COOKIE_CLEAR_OPTIONS);

    res.clearCookie(COOKIE_NAMES.REFRESH_TOKEN, REFRESH_COOKIE_CLEAR_OPTIONS);

    return res.status(200).json({
      success: true,
      message: "Your account has been deactivated successfully.",
      data: {
        status: result.status,
      },
    });
  } catch (error) {
    return next(error);
  }
}
