import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Protect the dedicated integration-test database.
const databaseUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : null;

if (
  !databaseUrl ||
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.port !== "5540" ||
  databaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Integration tests require secure_auth_test on localhost:5540",
  );
}

const { prisma } = await import("../../src/lib/prisma.js");
const { listAuditLogs } =
  await import("../../src/modules/audit/audit-query.service.js");

const ACTION_PREFIX = "AUDIT_QUERY_TEST_";

describe("Audit log query integration", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    try {
      await prisma.auditLog.deleteMany({
        where: {
          action: {
            startsWith: ACTION_PREFIX,
          },
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  beforeAll(async () => {
    await prisma.auditLog.createMany({
      data: [
        {
          action: `${ACTION_PREFIX}ONE`,
          resource: "AUDIT_QUERY_TEST",
          resourceId: "test-user-1",
          metadata: {
            previousStatus: "ACTIVE",
            newStatus: "SUSPENDED",
            accessToken: "must-not-be-exposed",
          },
        },
        {
          action: `${ACTION_PREFIX}TWO`,
          resource: "SESSION",
          resourceId: "test-session-1",
          metadata: {
            revokeReason: "ADMIN_ACTION",
          },
        },
        {
          action: `${ACTION_PREFIX}THREE`,
          resource: "AUDIT_QUERY_TEST",
          resourceId: "test-user-2",
        },
      ],
    });
  });

  it("should return paginated audit logs", async () => {
    const result = await listAuditLogs({
      page: 1,
      limit: 1,
      resource: "AUDIT_QUERY_TEST",
    });

    expect(result.logs).toHaveLength(1);

    expect(result.pagination).toMatchObject({
      page: 1,
      limit: 1,
      totalItems: 2,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });
  });

  it("should reject pagination beyond the maximum offset", async () => {
    await expect(
      listAuditLogs({
        page: 10_002,
        limit: 1,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("should filter audit logs by exact action", async () => {
    const result = await listAuditLogs({
      action: `${ACTION_PREFIX}ONE`,
    });

    expect(result.logs).toHaveLength(1);
    expect(result.logs[0].action).toBe(`${ACTION_PREFIX}ONE`);
  });

  it("should filter audit logs by resource", async () => {
    const result = await listAuditLogs({
      resource: "SESSION",
      action: `${ACTION_PREFIX}TWO`,
    });

    expect(result.logs).toHaveLength(1);
    expect(result.logs[0].resource).toBe("SESSION");
  });

  it("should redact sensitive metadata", async () => {
    const result = await listAuditLogs({
      action: `${ACTION_PREFIX}ONE`,
    });

    expect(result.logs[0].metadata).toMatchObject({
      previousStatus: "ACTIVE",
      newStatus: "SUSPENDED",
      accessToken: "[REDACTED]",
    });
  });

  it("should reject invalid pagination parameters", async () => {
    await expect(
      listAuditLogs({
        page: 0,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("should reject an invalid date range", async () => {
    await expect(
      listAuditLogs({
        startDate: "2026-12-12T12:00:00.000Z",
        endDate: "2026-12-11T12:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
