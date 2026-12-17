import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAuditLog: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    auditLog: {
      create: mocks.createAuditLog,
    },
  },
}));

const { recordAuditEvent } = await import("./audit-log.service.js");

describe("recordAuditEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createAuditLog.mockResolvedValue({
      id: "audit-log-test-id",
      action: "USER_LOGIN",
    });
  });

  it("creates an audit event with the supplied data", async () => {
    const event = {
      actorUserId: "550e8400-e29b-41d4-a716-446655440000",
      targetUserId: "550e8400-e29b-41d4-a716-446655440001",
      action: "USER_LOGIN",
      resource: "USER",
      resourceId: "550e8400-e29b-41d4-a716-446655440001",
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
      metadata: {
        method: "password",
        result: "success",
      },
    };

    const result = await recordAuditEvent(event);

    expect(mocks.createAuditLog).toHaveBeenCalledWith({
      data: {
        ...event,
      },
    });

    expect(result).toEqual({
      id: "audit-log-test-id",
      action: "USER_LOGIN",
    });
  });

  it("uses null for omitted optional fields", async () => {
    await recordAuditEvent({
      action: "USER_LOGIN",
    });

    expect(mocks.createAuditLog).toHaveBeenCalledWith({
      data: {
        actorUserId: null,
        targetUserId: null,
        action: "USER_LOGIN",
        resource: null,
        resourceId: null,
        ipAddress: null,
        userAgent: null,
      },
    });
  });

  // it("truncates IP address and user-agent values", async () => {
  //   const ipAddress = "1".repeat(60);
  //   const userAgent = "A".repeat(600);

  //   await recordAuditEvent({
  //     action: "USER_LOGIN",
  //     ipAddress,
  //     userAgent,
  //   });

  //   const { data } = mocks.createAuditLog.mock.calls[0][0];

  //   expect(data.ipAddress).toHaveLength(45);
  //   expect(data.userAgent).toHaveLength(512);
  // });

  it("rejects IP addresses and user-agent values exceeding maximum lengths", async () => {
    await expect(
      recordAuditEvent({
        action: "TEST_EVENT",
        ipAddress: "x".repeat(46),
      }),
    ).rejects.toThrow();

    await expect(
      recordAuditEvent({
        action: "TEST_EVENT",
        userAgent: "x".repeat(513),
      }),
    ).rejects.toThrow();

    expect(mocks.createAuditLog).not.toHaveBeenCalled();
  });

  it("redacts sensitive metadata keys recursively", async () => {
    await recordAuditEvent({
      action: "PASSWORD_CHANGED",
      metadata: {
        method: "password",
        password: "plain-text-password",
        nested: {
          accessToken: "access-token-value",
          refreshToken: "refresh-token-value",
          safeValue: "visible",
        },
        entries: [
          {
            authorization: "Bearer secret",
          },
        ],
      },
    });

    const { data } = mocks.createAuditLog.mock.calls[0][0];

    expect(data.metadata).toEqual({
      method: "password",
      password: "[REDACTED]",
      nested: {
        accessToken: "[REDACTED]",
        refreshToken: "[REDACTED]",
        safeValue: "visible",
      },
      entries: [
        {
          authorization: "[REDACTED]",
        },
      ],
    });
  });

  it("uses the supplied transaction client", async () => {
    const transactionCreate = vi.fn().mockResolvedValue({
      id: "transaction-audit-id",
    });

    const tx = {
      auditLog: {
        create: transactionCreate,
      },
    };

    await recordAuditEvent(
      {
        action: "SESSION_REVOKED",
      },
      { db: tx },
    );

    expect(transactionCreate).toHaveBeenCalledWith({
      data: {
        actorUserId: null,
        targetUserId: null,
        action: "SESSION_REVOKED",
        resource: null,
        resourceId: null,
        ipAddress: null,
        userAgent: null,
      },
    });

    expect(mocks.createAuditLog).not.toHaveBeenCalled();
  });

  it("rejects an empty action", async () => {
    await expect(
      recordAuditEvent({
        action: " ",
      }),
    ).rejects.toThrow();

    expect(mocks.createAuditLog).not.toHaveBeenCalled();
  });

  it("rejects an invalid actor user ID", async () => {
    await expect(
      recordAuditEvent({
        actorUserId: "not-a-uuid",
        action: "USER_LOGIN",
      }),
    ).rejects.toThrow();

    expect(mocks.createAuditLog).not.toHaveBeenCalled();
  });

  it("rejects unknown event properties", async () => {
    await expect(
      recordAuditEvent({
        action: "USER_LOGIN",
        password: "should-not-be-accepted",
      }),
    ).rejects.toThrow();

    expect(mocks.createAuditLog).not.toHaveBeenCalled();
  });
});
