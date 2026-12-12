import { getUserDetails } from "./admin-user-details.service.js";

export async function getUserDetailsController(req, res, next) {
  try {
    const result = await getUserDetails(req.params.userId);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
