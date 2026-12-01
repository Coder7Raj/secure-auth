import { Router } from "express";
import {
  forgotPasswordRateLimiter,
  loginRateLimiter,
  refreshRateLimiter,
  registerRateLimiter,
  resendVerificationRateLimiter,
  resetPasswordRateLimiter,
  verifyEmailRateLimiter,
} from "../../common/middleware/rate-limiters.js";
import { requireAuth } from "../../common/middleware/require-auth.js";
import { getCurrentUserController } from "../auth/controllers/get-current-user.controller.js";
import {
  listSessionsController,
  revokeOtherSessionsController,
  revokeSessionController,
} from "../auth/session/session.controller.js";
import { changePasswordController } from "./controllers/change-password.controller.js";
import { forgotPasswordController } from "./controllers/forgot-password.controller.js";
import { loginController } from "./controllers/login.controller.js";
import { logoutController } from "./controllers/logout.controller.js";
import { refreshController } from "./controllers/refresh.controller.js";
import { registerController } from "./controllers/register.controller.js";
import { resendVerificationController } from "./controllers/resend-verification.controller.js";
import { resetPasswordController } from "./controllers/reset-password.controller.js";
import { verifyEmailController } from "./controllers/verify-email.controller.js";

const authRouter = Router();

authRouter.post("/register", registerRateLimiter, registerController);

authRouter.post("/verify-email", verifyEmailRateLimiter, verifyEmailController);

authRouter.post(
  "/resend-verification",
  resendVerificationRateLimiter,
  resendVerificationController,
);

authRouter.post("/login", loginRateLimiter, loginController);

authRouter.post("/refresh", refreshRateLimiter, refreshController);

authRouter.get("/me", requireAuth, getCurrentUserController);

authRouter.post(
  "/forgot-password",
  forgotPasswordRateLimiter,
  forgotPasswordController,
);

authRouter.post(
  "/reset-password",
  resetPasswordRateLimiter,
  resetPasswordController,
);

authRouter.post("/change-password", requireAuth, changePasswordController);

authRouter.post("/logout", requireAuth, logoutController);

// Session management
authRouter.get("/sessions", requireAuth, listSessionsController);

// IMPORTANT: Register this before /sessions/:sessionId.
authRouter.delete(
  "/sessions/others",
  requireAuth,
  revokeOtherSessionsController,
);

authRouter.delete("/sessions/:sessionId", requireAuth, revokeSessionController);

export default authRouter;
