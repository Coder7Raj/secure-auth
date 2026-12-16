import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { sanitizeAuditMetadata } from "./audit-metadata.js";
import { listAuditLogsSchema } from "./schemas/list-audit-logs.schema.js";

export async function listAuditLogs(input) {
  const validation = listAuditLogsSchema.safeParse(input);

  if (!validation.success) {
    throw new AppError("Invalid audit log query parameters.", 400);
  }

  const {
    page,
    limit,
    actorUserId,
    targetUserId,
    action,
    resource,
    startDate,
    endDate,
    sortOrder,
  } = validation.data;

  const where = {
    ...(actorUserId && { actorUserId }),
    ...(targetUserId && { targetUserId }),
    ...(action && { action }),
    ...(resource && { resource }),

    ...(startDate || endDate
      ? {
          createdAt: {
            ...(startDate && { gte: startDate }),
            ...(endDate && { lte: endDate }),
          },
        }
      : {}),
  };

  const [logs, totalItems] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,

      orderBy: [{ createdAt: sortOrder }, { id: sortOrder }],

      select: {
        id: true,
        actorUserId: true,
        targetUserId: true,
        action: true,
        resource: true,
        resourceId: true,
        ipAddress: true,
        userAgent: true,
        metadata: true,
        createdAt: true,

        actor: {
          select: {
            email: true,
          },
        },

        target: {
          select: {
            email: true,
          },
        },
      },
    }),

    prisma.auditLog.count({ where }),
  ]);

  const totalPages = Math.ceil(totalItems / limit);

  return {
    logs: logs.map((log) => ({
      ...log,
      metadata:
        log.metadata === null ? null : sanitizeAuditMetadata(log.metadata),
    })),

    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}
