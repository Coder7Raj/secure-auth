import { Router } from "express";

import { requireAuth } from "../../common/middleware/require-auth.js";
import { requirePermission } from "../../common/middleware/require-permission.js";
import { updateUserStatusController } from "./admin.controller.js";

const router = Router();

router.use(requireAuth);

router.patch(
  "/users/:userId/status",
  requirePermission("users:suspend:any"),
  updateUserStatusController,
);

export default router;
