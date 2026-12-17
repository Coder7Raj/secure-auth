import { Router } from "express";

import { requireAuth } from "../../common/middleware/require-auth.js";
import { requirePermission } from "../../common/middleware/require-permission.js";
import { getCurrentUserController } from "../auth/controllers/get-current-user.controller.js";
import { deactivateAccountController } from "./account-deactivation.controller.js";
import { updateProfileController } from "./profile.controller.js";

const router = Router();

router.get(
  "/me",
  requireAuth,
  requirePermission("profile:read:self"),
  getCurrentUserController,
);

router.patch(
  "/me",
  requireAuth,
  requirePermission("profile:update:self"),
  updateProfileController,
);

router.post("/me/deactivate", requireAuth, deactivateAccountController);

export default router;
