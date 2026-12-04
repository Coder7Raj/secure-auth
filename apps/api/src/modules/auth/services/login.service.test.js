import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verifyPassword: vi.fn(),
  findUnique: vi.fn(),
  createLoginAttempt: vi.fn(),
  updateUser: vi.fn(),
  createSessionInTransaction: vi.fn(),
  transaction: vi.fn(),
  consumeLoginAttempt: vi.fn(),
  resetAccountThrottle: vi.fn(),
  recordAuditEvent: vi.fn(),
}));

vi.mock("./password.service.js", () => ({
  hashPassword: vi.fn().mockResolvedValue("dummy-password-hash"),
  verifyPassword: mocks.verifyPassword,
}));

vi.mock("./login-throttle.service.js", () => ({
  consumeLoginAttempt: mocks.consumeLoginAttempt,
  resetAccountThrottle: mocks.resetAccountThrottle,
}));

vi.mock("../../audit/audit-log.service.js", () => ({
  recordAuditEvent: mocks.recordAuditEvent,
}));

vi.mock("../../../lib/prisma.js", () => ({
  prisma: {
    user: {
      findUnique: mocks.findUnique,
      update: mocks.updateUser,
    },
    loginAttempt: {
      create: mocks.createLoginAttempt,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("../session/session.service.js", () => ({
  createSessionInTransaction: mocks.createSessionInTransaction,
}));

import { loginUser } from "./login.service.js";

const activeUser = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  email: "user@example.com",
  passwordHash: "stored-password-hash",
  firstName: "Test",
  lastName: "User",
  status: "ACTIVE",
};

const sessionResult = {
  session: {
    id: "650e8400-e29b-41d4-a716-446655440000",
    userId: activeUser.id,
  },
  refreshToken: "test-refresh-token",
};

describe("loginUser", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.verifyPassword.mockResolvedValue(true);

    mocks.consumeLoginAttempt.mockResolvedValue({
      allowed: true,
      retryAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    mocks.resetAccountThrottle.mockResolvedValue(undefined);

    mocks.findUnique.mockResolvedValue(activeUser);

    mocks.createLoginAttempt.mockResolvedValue({});
    mocks.updateUser.mockResolvedValue({});

    mocks.createSessionInTransaction.mockResolvedValue(sessionResult);

    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        user: {
          update: mocks.updateUser,
        },
        loginAttempt: {
          create: mocks.createLoginAttempt,
        },
      }),
    );
  });

  mocks.recordAuditEvent.mockResolvedValue({});

  it("should record an audit event for invalid credentials", async () => {
    mocks.verifyPassword.mockResolvedValue(false);

    await expect(
      loginUser({
        email: activeUser.email,
        password: "WrongPassword123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith({
      targetUserId: activeUser.id,
      action: "USER_LOGIN_FAILED",
      resource: "USER",
      resourceId: activeUser.id,
      ipAddress: undefined,
      userAgent: undefined,
      metadata: {
        failureReason: "INVALID_CREDENTIALS",
      },
    });
  });

  it("should record an audit event when the account does not exist", async () => {
    mocks.findUnique.mockResolvedValue(null);
    mocks.verifyPassword.mockResolvedValue(false);

    await expect(
      loginUser({
        email: "unknown@example.com",
        password: "ValidPassword123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith({
      targetUserId: null,
      action: "USER_LOGIN_FAILED",
      resource: null,
      resourceId: null,
      ipAddress: undefined,
      userAgent: undefined,
      metadata: {
        failureReason: "INVALID_CREDENTIALS",
      },
    });
  });

  it("should record an audit event when login is blocked for an unverified account", async () => {
    mocks.findUnique.mockResolvedValue({
      ...activeUser,
      status: "PENDING_VERIFICATION",
    });

    await expect(
      loginUser({
        email: activeUser.email,
        password: "ValidPassword123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
    });

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith({
      targetUserId: activeUser.id,
      action: "USER_LOGIN_BLOCKED",
      resource: "USER",
      resourceId: activeUser.id,
      ipAddress: undefined,
      userAgent: undefined,
      metadata: {
        failureReason: "ACCOUNT_UNVERIFIED",
      },
    });
  });

  it("should roll back successful login when audit persistence fails", async () => {
    mocks.recordAuditEvent.mockRejectedValue(
      new Error("Audit persistence failed"),
    );

    await expect(
      loginUser({
        email: activeUser.email,
        password: "ValidPassword123!",
      }),
    ).rejects.toThrow("Audit persistence failed");

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.createSessionInTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(mocks.createLoginAttempt).toHaveBeenCalledTimes(1);
    expect(mocks.resetAccountThrottle).not.toHaveBeenCalled();
  });

  it("should record a successful login audit event inside the transaction", async () => {
    let transactionClient;

    mocks.transaction.mockImplementation(async (callback) => {
      transactionClient = {
        user: {
          update: mocks.updateUser,
        },
        loginAttempt: {
          create: mocks.createLoginAttempt,
        },
      };

      return callback(transactionClient);
    });

    await loginUser(
      {
        email: activeUser.email,
        password: "ValidPassword123!",
      },
      {
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      },
    );

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      {
        actorUserId: activeUser.id,
        targetUserId: activeUser.id,
        action: "USER_LOGIN",
        resource: "USER",
        resourceId: activeUser.id,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
        metadata: {
          authenticationMethod: "PASSWORD",
        },
      },
      { db: transactionClient },
    );
  });

  it("should reject login when the throttle limit is exceeded", async () => {
    const retryAt = new Date(Date.now() + 60_000);

    mocks.consumeLoginAttempt.mockResolvedValue({
      allowed: false,
      retryAt,
    });

    await expect(
      loginUser(
        {
          email: activeUser.email,
          password: "ValidPassword123!",
        },
        {
          ipAddress: "127.0.0.1",
        },
      ),
    ).rejects.toMatchObject({
      statusCode: 429,
      retryAfterSeconds: expect.any(Number),
    });

    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.createSessionInTransaction).not.toHaveBeenCalled();
  });

  it("should reject when the user does not exist", async () => {
    mocks.findUnique.mockResolvedValue(null);
    mocks.verifyPassword.mockResolvedValue(false);

    await expect(
      loginUser({
        email: "unknown@example.com",
        password: "ValidPassword123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid email or password.",
    });

    expect(mocks.verifyPassword).toHaveBeenCalled();
    expect(mocks.createLoginAttempt).toHaveBeenCalledWith({
      data: {
        userId: null,
        email: "unknown@example.com",
        ipAddress: null,
        userAgent: null,
        success: false,
        failureReason: "INVALID_CREDENTIALS",
      },
    });

    expect(mocks.createSessionInTransaction).not.toHaveBeenCalled();
  });

  it("should reject when the password is incorrect", async () => {
    mocks.verifyPassword.mockResolvedValue(false);

    await expect(
      loginUser({
        email: activeUser.email,
        password: "WrongPassword123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid email or password.",
    });

    expect(mocks.createSessionInTransaction).not.toHaveBeenCalled();
  });

  it("should reject accounts pending email verification", async () => {
    mocks.findUnique.mockResolvedValue({
      ...activeUser,
      status: "PENDING_VERIFICATION",
    });

    await expect(
      loginUser({
        email: activeUser.email,
        password: "ValidPassword123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: "Please verify your email before logging in.",
    });

    expect(mocks.createSessionInTransaction).not.toHaveBeenCalled();
  });

  it("should reject unavailable accounts", async () => {
    mocks.findUnique.mockResolvedValue({
      ...activeUser,
      status: "SUSPENDED",
    });

    await expect(
      loginUser({
        email: activeUser.email,
        password: "ValidPassword123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: "Your account is currently unavailable.",
    });

    expect(mocks.createSessionInTransaction).not.toHaveBeenCalled();
  });

  it("should create a session for valid credentials", async () => {
    const result = await loginUser(
      {
        email: activeUser.email,
        password: "ValidPassword123!",
      },
      {
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      },
    );

    expect(mocks.transaction).toHaveBeenCalledTimes(1);

    expect(mocks.createSessionInTransaction).toHaveBeenCalledWith(
      expect.any(Object),
      {
        userId: activeUser.id,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      },
    );

    expect(mocks.updateUser).toHaveBeenCalledTimes(1);

    expect(mocks.updateUser).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: activeUser.id },
        data: { lastLoginAt: expect.any(Date) },
      }),
    );

    expect(mocks.createLoginAttempt).toHaveBeenCalledTimes(1);

    expect(mocks.createLoginAttempt).toHaveBeenCalledWith({
      data: {
        userId: activeUser.id,
        email: activeUser.email,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
        success: true,
        failureReason: null,
      },
    });

    expect(result.user).toEqual({
      id: activeUser.id,
      email: activeUser.email,
      firstName: activeUser.firstName,
      lastName: activeUser.lastName,
      status: "ACTIVE",
    });

    expect(result.session).toEqual(sessionResult.session);
    expect(result.refreshToken).toBe(sessionResult.refreshToken);

    expect(mocks.resetAccountThrottle).toHaveBeenCalledTimes(1);
    expect(mocks.resetAccountThrottle).toHaveBeenCalledWith(activeUser.email);
  });

  it("should normalize email before looking up the user", async () => {
    await loginUser({
      email: "  USER@EXAMPLE.COM  ",
      password: "ValidPassword123!",
    });

    expect(mocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: "user@example.com" },
      }),
    );
  });

  it("should not reset the account throttle when the login transaction fails", async () => {
    mocks.createLoginAttempt.mockRejectedValue(
      new Error("Login attempt persistence failed"),
    );

    await expect(
      loginUser(
        {
          email: activeUser.email,
          password: "ValidPassword123!",
        },
        {
          ipAddress: "127.0.0.1",
          userAgent: "Vitest",
        },
      ),
    ).rejects.toThrow("Login attempt persistence failed");

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.createSessionInTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(mocks.resetAccountThrottle).not.toHaveBeenCalled();
  });
});
