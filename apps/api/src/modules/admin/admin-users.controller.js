import { listUsers } from "./admin.service.js";

export async function listUsersController(req, res, next) {
  try {
    const result = await listUsers(req.query);

    return res.status(200).json({
      success: true,
      data: result.users,
      pagination: result.pagination,
    });
  } catch (error) {
    return next(error);
  }
}
