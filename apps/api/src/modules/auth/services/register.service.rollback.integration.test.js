import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { recordAuditEventMock, sendVerificationEmailMock } = vi.hoisted(() => ({
  recordAuditEventMock: vi.fn(),
  sendVerificationEmailMock: vi.fn(),
}));

vi.mock("../../audit/audit-log.service.js", () => ({
  recordAuditEvent: recordAuditEventMock,
}));

vi.mock("../../email/email.service.js", () => ({
  sendVerificationEmail: sendVerificationEmailMock,
}));

const databaseUrl = new URL(process.env.DATABASE_URL ?? "http://invalid");

if (
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.port !== "5540" ||
  databaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Integration tests require secure_auth_test on localhost:5540",
  );
}

let prisma;
let registerUser;

const testEmailPrefix = "register-rollback-";

beforeAll(async () => {
  const prismaModule = await import("../../../lib/prisma.js");
  const registrationModule = await import("./register.service.js");

  prisma = prismaModule.prisma;
  registerUser = registrationModule.registerUser;

  await prisma.$connect();
});

afterAll(async () => {
  if (!prisma) {
    return;
  }

  const users = await prisma.user.findMany({
    where: {
      email: {
        startsWith: testEmailPrefix,
      },
    },
    select: {
      id: true,
    },
  });

  const userIds = users.map((user) => user.id);

  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        targetUserId: {
          in: userIds,
        },
      },
    });

    await prisma.emailVerificationToken.deleteMany({
      where: {
        userId: {
          in: userIds,
        },
      },
    });

    await prisma.user.deleteMany({
      where: {
        id: {
          in: userIds,
        },
      },
    });
  }

  await prisma.$disconnect();
});

describe("registerUser transaction rollback integration", () => {
  it("rolls back user and verification token creation when audit logging fails", async () => {
    const input = {
      email: `${testEmailPrefix}${randomUUID()}@example.com`,
      password: "StrongPassword123!",
      firstName: "Rollback",
      lastName: "Integration",
    };

    const auditError = new Error("Audit database write failed");

    recordAuditEventMock.mockReset();
    sendVerificationEmailMock.mockClear();

    recordAuditEventMock.mockRejectedValueOnce(auditError);

    await expect(registerUser(input)).rejects.toBe(auditError);

    // The user creation must have been rolled back.
    const storedUser = await prisma.user.findUnique({
      where: {
        email: input.email,
      },
    });

    expect(storedUser).toBeNull();

    // The verification token must also have been rolled back.
    const tokenCount = await prisma.emailVerificationToken.count({
      where: {
        user: {
          email: input.email,
        },
      },
    });

    expect(tokenCount).toBe(0);

    // Email delivery must not happen after a failed transaction.
    expect(sendVerificationEmailMock).not.toHaveBeenCalled();

    // Audit logging must have been attempted inside the transaction.
    expect(recordAuditEventMock).toHaveBeenCalledOnce();

    const [auditEvent, options] = recordAuditEventMock.mock.calls[0];

    expect(auditEvent).toMatchObject({
      action: "USER_REGISTERED",
      resource: "USER",
      metadata: {
        method: "SELF_SERVICE",
      },
    });

    expect(options.db).toBeDefined();
  });
});
