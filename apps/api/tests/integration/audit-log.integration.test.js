import { randomUUID } from "node:crypto";
import request from "supertest";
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

// Import database-dependent modules after the guard.
const { default: app } = await import("../../src/app.js");
const { prisma } = await import("../../src/lib/prisma.js");
const { hashPassword } =
  await import("../../src/modules/auth/services/password.service.js");

const EMAIL_PREFIX = "audit-http-test-";
const PASSWORD = "StrongPassword123!";

describe("Admin audit-log integration", () => {
  const createdEmails = [];
  const createdAuditLogIds = [];

  let userRole;
  let superAdminRole;

  let superAdmin;
  let regularUser;

  let superAdminCookies;
  let userCookies;

  beforeAll(async () => {
    await prisma.$connect();

    [userRole, superAdminRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({
        where: { name: "USER" },
      }),
      prisma.role.findUniqueOrThrow({
        where: { name: "SUPER_ADMIN" },
      }),
    ]);

    async function createUser(role) {
      const email = `${EMAIL_PREFIX}${randomUUID()}@example.com`;
      createdEmails.push(email);

      return prisma.user.create({
        data: {
          email,
          passwordHash: await hashPassword(PASSWORD),
          firstName: "Audit",
          lastName: "Integration",
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
          roles: {
            create: {
              role: {
                connect: { id: role.id },
              },
            },
          },
        },
      });
    }

    superAdmin = await createUser(superAdminRole);
    regularUser = await createUser(userRole);

    async function login(user) {
      const response = await request(app)
        .post("/api/v1/auth/login")
        .set("Origin", "http://localhost:5173")
        .send({
          email: user.email,
          password: PASSWORD,
        });

      if (response.status !== 200) {
        console.error("LOGIN FAILED:", {
          email: user.email,
          status: response.status,
          body: response.body,
          text: response.text,
        });
      }

      expect(response.status).toBe(200);

      return response.headers["set-cookie"];
    }

    superAdminCookies = await login(superAdmin);
    userCookies = await login(regularUser);

    // Create deterministic audit records.
    async function createAuditLog(data) {
      const log = await prisma.auditLog.create({
        data: {
          actorUserId: superAdmin.id,
          targetUserId: regularUser.id,
          action: "USER_STATUS_CHANGED",
          resource: "USER",
          resourceId: regularUser.id,
          ipAddress: "127.0.0.1",
          userAgent: "Audit Integration Test",
          metadata: {},
          ...data,
        },
      });

      createdAuditLogIds.push(log.id);

      return log;
    }

    await createAuditLog({
      action: "AUDIT_TEST_FIRST",
      metadata: {
        previousStatus: "ACTIVE",
        newStatus: "SUSPENDED",
        accessToken: "sensitive-access-token",
        nested: {
          password: "sensitive-password",
        },
      },
      createdAt: new Date("2026-01-10T10:00:00.000Z"),
    });

    await createAuditLog({
      action: "AUDIT_TEST_SECOND",
      resource: "SESSION",
      metadata: {
        reason: "ADMIN_ACTION",
      },
      createdAt: new Date("2026-01-11T10:00:00.000Z"),
    });

    await createAuditLog({
      action: "AUDIT_TEST_THIRD",
      targetUserId: superAdmin.id,
      metadata: {
        reason: "SECURITY_EVENT",
      },
      createdAt: new Date("2026-01-12T10:00:00.000Z"),
    });

    for (let i = 1; i <= 3; i++) {
      await createAuditLog({
        action: "AUDIT_TEST_PAGINATION",
        metadata: {
          sequence: i,
        },
        createdAt: new Date(
          `2026-01-${String(20 + i).padStart(2, "0")}T10:00:00.000Z`,
        ),
      });
    }
  });

  afterAll(async () => {
    try {
      const userIds = [superAdmin?.id, regularUser?.id].filter(Boolean);

      const auditConditions = [
        {
          id: {
            in: createdAuditLogIds,
          },
        },
      ];

      if (userIds.length > 0) {
        auditConditions.push(
          { actorUserId: { in: userIds } },
          { targetUserId: { in: userIds } },
        );
      }

      await prisma.auditLog.deleteMany({
        where: {
          OR: auditConditions,
        },
      });

      await prisma.loginAttempt.deleteMany({
        where: {
          email: {
            startsWith: EMAIL_PREFIX,
          },
        },
      });

      await prisma.user.deleteMany({
        where: {
          email: {
            startsWith: EMAIL_PREFIX,
          },
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  function auditRequest() {
    return request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Cookie", superAdminCookies)
      .set("Origin", "http://localhost:5173")
      .query({
        action: "AUDIT_TEST",
      });
  }

  it("should reject unauthenticated requests", async () => {
    await request(app).get("/api/v1/admin/audit-logs").expect(401);
  });

  it("should reject users without audit-log permission", async () => {
    await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Cookie", userCookies)
      .set("Origin", "http://localhost:5173")
      .expect(403);
  });

  it("should list audit logs for an authorized administrator", async () => {
    const response = await auditRequest()
      .query({
        action: "AUDIT_TEST_FIRST",
      })
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toBeInstanceOf(Array);

    expect(response.body.data).toHaveLength(1);

    expect(response.body.data[0]).toMatchObject({
      action: "AUDIT_TEST_FIRST",
      resource: "USER",
    });

    expect(response.body.pagination).toMatchObject({
      page: 1,
      limit: 20,
      totalItems: 1,
    });
  });

  it("should paginate audit logs", async () => {
    const response = await auditRequest()
      .query({
        action: "AUDIT_TEST_PAGINATION",
        page: 1,
        limit: 2,
      })
      .expect(200);

    expect(response.body.data).toHaveLength(2);

    expect(response.body.pagination).toMatchObject({
      page: 1,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });
  });

  it("should sort audit logs in ascending order", async () => {
    const response = await auditRequest()
      .query({
        action: "AUDIT_TEST_PAGINATION",
        sortOrder: "asc",
      })
      .expect(200);

    expect(response.body.data).toHaveLength(3);

    const timestamps = response.body.data.map((log) =>
      new Date(log.createdAt).getTime(),
    );

    expect(timestamps).toEqual([...timestamps].sort((a, b) => a - b));
  });

  it("should reject pagination beyond the maximum offset", async () => {
    await auditRequest()
      .query({
        page: 10_002,
        limit: 1,
      })
      .expect(400);
  });

  it("should filter audit logs by actor", async () => {
    const response = await auditRequest()
      .query({
        actorUserId: superAdmin.id,
        action: "AUDIT_TEST_FIRST",
      })
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].actorUserId).toBe(superAdmin.id);
  });

  it("should filter audit logs by target user", async () => {
    const response = await auditRequest()
      .query({
        targetUserId: superAdmin.id,
        action: "AUDIT_TEST_THIRD",
      })
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].targetUserId).toBe(superAdmin.id);
  });

  it("should filter audit logs by action", async () => {
    const response = await auditRequest()
      .query({
        action: "AUDIT_TEST_SECOND",
      })
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].action).toBe("AUDIT_TEST_SECOND");
  });

  it("should filter audit logs by resource", async () => {
    const response = await auditRequest()
      .query({
        resource: "SESSION",
        action: "AUDIT_TEST_SECOND",
      })
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].resource).toBe("SESSION");
  });

  it("should filter audit logs by date range", async () => {
    const response = await auditRequest()
      .query({
        startDate: "2026-01-10T00:00:00.000Z",
        endDate: "2026-01-11T23:59:59.999Z",
        action: "AUDIT_TEST_FIRST",
      })
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].action).toBe("AUDIT_TEST_FIRST");
  });

  it("should redact sensitive metadata fields", async () => {
    const response = await auditRequest()
      .query({
        action: "AUDIT_TEST_FIRST",
      })
      .expect(200);

    const log = response.body.data[0];

    expect(log.metadata).toMatchObject({
      accessToken: "[REDACTED]",
      nested: {
        password: "[REDACTED]",
      },
    });

    expect(JSON.stringify(log.metadata)).not.toContain(
      "sensitive-access-token",
    );

    expect(JSON.stringify(log.metadata)).not.toContain("sensitive-password");
  });

  it("should include actor and target email addresses", async () => {
    const response = await auditRequest()
      .query({
        action: "AUDIT_TEST_FIRST",
      })
      .expect(200);

    expect(response.body.data[0].actor.email).toBe(superAdmin.email);

    expect(response.body.data[0].target.email).toBe(regularUser.email);
  });

  it("should reject invalid pagination parameters", async () => {
    await auditRequest()
      .query({
        page: 0,
      })
      .expect(400);
  });

  it("should reject limits above 100", async () => {
    await auditRequest()
      .query({
        limit: 101,
      })
      .expect(400);
  });

  it("should reject invalid actor UUIDs", async () => {
    await auditRequest()
      .query({
        actorUserId: "invalid-id",
      })
      .expect(400);
  });

  it("should reject invalid date values", async () => {
    await auditRequest()
      .query({
        startDate: "not-a-date",
      })
      .expect(400);
  });

  it("should reject start dates after end dates", async () => {
    await auditRequest()
      .query({
        startDate: "2026-01-15T00:00:00.000Z",
        endDate: "2026-01-10T00:00:00.000Z",
      })
      .expect(400);
  });

  it("should reject unsupported query parameters", async () => {
    await auditRequest()
      .query({
        unexpected: "value",
      })
      .expect(400);
  });

  it("should reject invalid sort orders", async () => {
    await auditRequest()
      .query({
        sortOrder: "random",
      })
      .expect(400);
  });
});
