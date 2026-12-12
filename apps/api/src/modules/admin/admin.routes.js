import { Router } from "express";

import { requireAuth } from "../../common/middleware/require-auth.js";
import { requirePermission } from "../../common/middleware/require-permission.js";
import { listUsersController } from "./admin-users.controller.js";
import { updateUserStatusController } from "./admin.controller.js";

import { listAuditLogsController } from "../audit/audit-log-query.controller.js";
import { adminDashboardController } from "./admin-dashboard.controller.js";
import {
  assignRoleController,
  getRoleController,
  listPermissionsController,
  listRolesController,
  revokeRoleController,
} from "./role-management.controller.js";

const router = Router();

router.use(requireAuth);

router.get(
  "/dashboard",
  requirePermission("users:read:any"),
  adminDashboardController,
);

router.get("/roles", requirePermission("roles:read:any"), listRolesController);

router.get(
  "/permissions",
  requirePermission("permissions:read:any"),
  listPermissionsController,
);

router.get(
  "/roles/:roleId",
  requirePermission("roles:read:any"),
  getRoleController,
);

router.post(
  "/users/:userId/roles",
  requirePermission("roles:assign:any"),
  assignRoleController,
);

router.delete(
  "/users/:userId/roles/:roleId",
  requirePermission("roles:assign:any"),
  revokeRoleController,
);

router.get(
  "/audit-logs",
  requirePermission("audit-logs:read:any"),
  listAuditLogsController,
);

router.get("/users", requirePermission("users:read:any"), listUsersController);

router.patch(
  "/users/:userId/status",
  requirePermission("users:suspend:any"),
  updateUserStatusController,
);

export default router;
