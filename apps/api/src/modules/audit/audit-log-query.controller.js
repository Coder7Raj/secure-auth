import { listAuditLogs } from "./audit-query.service.js";

export async function listAuditLogsController(req, res, next) {
  try {
    const result = await listAuditLogs(req.query);

    return res.status(200).json({
      success: true,
      data: result.logs,
      pagination: result.pagination,
    });
  } catch (error) {
    return next(error);
  }
}
