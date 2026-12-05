import { Router } from "express";

import { requireAuth } from "../../common/middleware/require-auth.js";
import { requirePermission } from "../../common/middleware/require-permission.js";

import { PERMISSIONS } from "../rbac/rbac.constants.js";

import { updateUserStatusController } from "./controllers/user-status.controller.js";

const router = Router();

router.patch(
  "/users/:userId/status",
  requireAuth,
  requirePermission(PERMISSIONS.USERS_SUSPEND_ANY.key),
  updateUserStatusController,
);

export default router;
