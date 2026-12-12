import { getAdminDashboard } from "./admin-dashboard.service.js";

export async function adminDashboardController(req, res, next) {
  try {
    const result = await getAdminDashboard(req.query);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
