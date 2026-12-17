import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { buildDailyTrends } from "./dashboard-trends.js";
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

  const dashboardData = await prisma.$transaction(
    async (tx) => {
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
      ] = await Promise.all([
        tx.user.count(),

        tx.user.groupBy({
          by: ["status"],
          _count: { _all: true },
        }),

        tx.user.count({
          where: {
            createdAt: { gte: startDate },
          },
        }),

        tx.session.count(),

        tx.session.count({
          where: {
            revokedAt: null,
            expiresAt: { gt: now },
            user: { is: { status: "ACTIVE" } },
          },
        }),

        tx.session.count({
          where: {
            revokedAt: { not: null },
          },
        }),

        tx.loginAttempt.count({
          where: {
            attemptedAt: { gte: startDate },
          },
        }),

        tx.loginAttempt.count({
          where: {
            attemptedAt: { gte: startDate },
            success: true,
          },
        }),

        tx.loginAttempt.count({
          where: {
            attemptedAt: { gte: startDate },
            success: false,
          },
        }),

        tx.auditLog.count({
          where: {
            createdAt: { gte: startDate },
          },
        }),

        tx.$queryRaw`
        SELECT DATE("createdAt") AS date, COUNT(*)::int AS count
        FROM "users"
        WHERE "createdAt" >= ${startDate}
        GROUP BY DATE("createdAt")
        ORDER BY date ASC
      `,

        tx.$queryRaw`
        SELECT
          DATE("attemptedAt") AS date,
          COUNT(*) FILTER (WHERE success = true)::int AS successful,
          COUNT(*) FILTER (WHERE success = false)::int AS failed
        FROM "login_attempts"
        WHERE "attemptedAt" >= ${startDate}
        GROUP BY DATE("attemptedAt")
        ORDER BY date ASC
      `,

        tx.auditLog.groupBy({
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

      return {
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
      };
    },
    {
      isolationLevel: "RepeatableRead",
    },
  );

  const {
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
  } = dashboardData;

  // const statusCounts = Object.fromEntries(
  //   usersByStatus.map((item) => [item.status, item._count._all]),
  // );
  const statusCounts = Object.fromEntries(
    usersByStatus.map((item) => [item.status, item._count._all]),
  );

  const trends = buildDailyTrends({
    startDate,
    endDate: now,
    registrations,
    loginActivity,
  });
  return {
    generatedAt: now,
    period: {
      days,
      startDate,
      endDate: now,
    },

    // users: {
    //   total: totalUsers,
    //   newUsers,
    //   byStatus: {
    //     PENDING_VERIFICATION: statusCounts.PENDING_VERIFICATION ?? 0,
    //     ACTIVE: statusCounts.ACTIVE ?? 0,
    //     SUSPENDED: statusCounts.SUSPENDED ?? 0,
    //     DISABLED: statusCounts.DISABLED ?? 0,
    //   },
    // },
    users: {
      total: totalUsers,
      newUsers,
      byStatus: statusCounts,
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

    // trends: {
    //   registrations: registrations.map((item) => ({
    //     date: item.date,
    //     count: item.count,
    //   })),

    //   logins: loginActivity.map((item) => ({
    //     date: item.date,
    //     successful: item.successful,
    //     failed: item.failed,
    //   })),
    // },
    trends,
  };
}
