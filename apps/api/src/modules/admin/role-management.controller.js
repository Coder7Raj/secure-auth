import {
  assignRoleToUser,
  getRoleById,
  listPermissions,
  listRoles,
  revokeRoleFromUser,
} from "./role-management.service.js";

export async function listRolesController(req, res, next) {
  try {
    const roles = await listRoles();

    return res.status(200).json({
      success: true,
      data: roles,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listPermissionsController(req, res, next) {
  try {
    const permissions = await listPermissions();

    return res.status(200).json({
      success: true,
      data: permissions,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getRoleController(req, res, next) {
  try {
    const role = await getRoleById(req.params);

    return res.status(200).json({
      success: true,
      data: role,
    });
  } catch (error) {
    return next(error);
  }
}

export async function assignRoleController(req, res, next) {
  try {
    const result = await assignRoleToUser({
      userId: req.params.userId,
      roleId: req.body.roleId,
      body: req.body,
      actorUserId: req.auth.userId,
    });

    return res.status(result.assigned ? 201 : 200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function revokeRoleController(req, res, next) {
  try {
    const result = await revokeRoleFromUser({
      ...req.params,
      actorUserId: req.auth.userId,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
