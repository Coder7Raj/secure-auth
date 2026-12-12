import { Router } from "express";

import { requireAuth } from "../../common/middleware/require-auth.js";
import { requirePermission } from "../../common/middleware/require-permission.js";

import { adminDashboardController } from "./admin-dashboard.controller.js";
import { getUserDetailsController } from "./admin-user-details.controller.js";
import { listUsersController } from "./admin-users.controller.js";
import { updateUserStatusController } from "./admin.controller.js";

import { listAuditLogsController } from "../audit/audit-log-query.controller.js";

import {
  assignRoleController,
  getRoleController,
  listPermissionsController,
  listRolesController,
  revokeRoleController,
} from "./role-management.controller.js";

const router = Router();

// Authentication for all admin routes.
router.use(requireAuth);

// Dashboard.
router.get(
  "/dashboard",
  requirePermission("users:read:any"),
  adminDashboardController,
);

// Role management.
router.get("/roles", requirePermission("roles:read:any"), listRolesController);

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

// Permissions.
router.get(
  "/permissions",
  requirePermission("permissions:read:any"),
  listPermissionsController,
);

// Audit logs.
router.get(
  "/audit-logs",
  requirePermission("audit-logs:read:any"),
  listAuditLogsController,
);

// User management.
router.get("/users", requirePermission("users:read:any"), listUsersController);

router.get(
  "/users/:userId",
  requirePermission("users:read:any"),
  getUserDetailsController,
);

router.patch(
  "/users/:userId/status",
  requirePermission("users:suspend:any"),
  updateUserStatusController,
);

export default router;
