import { Router } from "express";

import { requireAuth } from "../../common/middleware/require-auth.js";
import { requirePermission } from "../../common/middleware/require-permission.js";
import { listUsersController } from "./admin-users.controller.js";
import { updateUserStatusController } from "./admin.controller.js";

const router = Router();

router.use(requireAuth);

router.patch(
  "/users/:userId/status",
  requirePermission("users:suspend:any"),
  updateUserStatusController,
);

router.get("/users", requirePermission("users:read:any"), listUsersController);

router.patch(
  "/users/:userId/status",
  requirePermission("users:suspend:any"),
  updateUserStatusController,
);

export default router;
