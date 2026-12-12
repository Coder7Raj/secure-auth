import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { dashboardQuerySchema } from "./schemas/admin-dashboard.schema.js";

export async function getAdminDashboard(input = {}) {
  const validation = dashboardQuerySchema.safeParse(input);

  if (!validation.success) {
    throw new AppError("Invalid dashboard query parameters.", 400);
  }

  const { days } = validation.data;

  const now = new Date();
  const startDate = new Date(now);
  startDate.setUTCDate(startDate.getUTCDate() - days);

  const [
    totalUsers,
    usersByStatus,
    newUsers,
    totalSessions,
    activeSessions,
    revokedSessions,
    totalLoginAttempts,
    successfulLogins,
    failedLogins,
    auditEvents,
    registrations,
    loginActivity,
    securityEvents,
  ] = await prisma.$transaction([
    prisma.user.count(),

    prisma.user.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),

    prisma.user.count({
      where: {
        createdAt: { gte: startDate },
      },
    }),

    prisma.session.count(),

    prisma.session.count({
      where: {
        revokedAt: null,
        expiresAt: { gt: now },
        user: { is: { status: "ACTIVE" } },
      },
    }),

    prisma.session.count({
      where: {
        revokedAt: { not: null },
      },
    }),

    prisma.loginAttempt.count({
      where: {
        attemptedAt: { gte: startDate },
      },
    }),

    prisma.loginAttempt.count({
      where: {
        attemptedAt: { gte: startDate },
        success: true,
      },
    }),

    prisma.loginAttempt.count({
      where: {
        attemptedAt: { gte: startDate },
        success: false,
      },
    }),

    prisma.auditLog.count({
      where: {
        createdAt: { gte: startDate },
      },
    }),

    prisma.$queryRaw`
      SELECT
        DATE("createdAt") AS date,
        COUNT(*)::int AS count
      FROM "users"
      WHERE "createdAt" >= ${startDate}
      GROUP BY DATE("createdAt")
      ORDER BY date ASC
    `,

    prisma.$queryRaw`
      SELECT
        DATE("attemptedAt") AS date,
        COUNT(*) FILTER (WHERE success = true)::int AS successful,
        COUNT(*) FILTER (WHERE success = false)::int AS failed
      FROM "login_attempts"
      WHERE "attemptedAt" >= ${startDate}
      GROUP BY DATE("attemptedAt")
      ORDER BY date ASC
    `,

    prisma.auditLog.groupBy({
      by: ["action"],
      where: {
        createdAt: { gte: startDate },
        action: {
          in: [
            "REFRESH_TOKEN_REUSE_DETECTED",
            "SESSION_REVOKED",
            "USER_STATUS_CHANGED",
            "PASSWORD_RESET_COMPLETED",
            "OTHER_SESSIONS_REVOKED",
          ],
        },
      },
      _count: { _all: true },
      orderBy: {
        _count: {
          action: "desc",
        },
      },
    }),
  ]);

  const statusCounts = Object.fromEntries(
    usersByStatus.map((item) => [item.status, item._count._all]),
  );

  return {
    generatedAt: now,
    period: {
      days,
      startDate,
      endDate: now,
    },

    users: {
      total: totalUsers,
      newUsers,
      byStatus: {
        PENDING_VERIFICATION: statusCounts.PENDING_VERIFICATION ?? 0,
        ACTIVE: statusCounts.ACTIVE ?? 0,
        SUSPENDED: statusCounts.SUSPENDED ?? 0,
        DISABLED: statusCounts.DISABLED ?? 0,
      },
    },

    sessions: {
      total: totalSessions,
      active: activeSessions,
      revoked: revokedSessions,
    },

    loginActivity: {
      total: totalLoginAttempts,
      successful: successfulLogins,
      failed: failedLogins,
      successRate:
        totalLoginAttempts === 0
          ? 0
          : Number(((successfulLogins / totalLoginAttempts) * 100).toFixed(2)),
    },

    audit: {
      totalEvents: auditEvents,
      securityEvents: securityEvents.map((event) => ({
        action: event.action,
        count: event._count._all,
      })),
    },

    trends: {
      registrations: registrations.map((item) => ({
        date: item.date,
        count: item.count,
      })),

      logins: loginActivity.map((item) => ({
        date: item.date,
        successful: item.successful,
        failed: item.failed,
      })),
    },
  };
}
