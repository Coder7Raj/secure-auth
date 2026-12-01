import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/change-password.service.js", () => ({
  changePassword: vi.fn(),
}));

import { changePassword } from "../services/change-password.service.js";
import { changePasswordController } from "./change-password.controller.js";

const userId = "11111111-1111-4111-8111-111111111111";
const sessionId = "22222222-2222-4222-8222-222222222222";

const validBody = {
  currentPassword: "CurrentPassword123!",
  newPassword: "NewPassword456!",
};

function createMocks({
  body = validBody,
  auth = {
    userId,
    sessionId,
  },
  ip = "127.0.0.1",
  userAgent = "Vitest Test Agent",
} = {}) {
  const req = {
    body,
    auth,
    ip,
    get: vi.fn().mockReturnValue(userAgent),
  };

  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };

  const next = vi.fn();

  return { req, res, next };
}

describe("changePasswordController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    changePassword.mockResolvedValue({
      success: true,
      passwordChangedAt: new Date(),
      revokedSessionCount: 2,
    });
  });

  it("changes the password and returns a success response", async () => {
    const { req, res, next } = createMocks();

    await changePasswordController(req, res, next);

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: validBody.currentPassword,
      newPassword: validBody.newPassword,
      userId,
      currentSessionId: sessionId,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest Test Agent",
    });

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Password changed successfully.",
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("rejects invalid input without calling the service", async () => {
    const { req, res, next } = createMocks({
      body: {
        currentPassword: "short",
        newPassword: "short",
      },
    });

    await changePasswordController(req, res, next);

    expect(changePassword).not.toHaveBeenCalled();

    expect(res.status).toHaveBeenCalledWith(400);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        message: "Validation failed.",
        errors: expect.arrayContaining([
          expect.objectContaining({
            field: "newPassword",
          }),
        ]),
      }),
    );

    expect(next).not.toHaveBeenCalled();
  });

  it("rejects unexpected request properties", async () => {
    const { req, res, next } = createMocks({
      body: {
        ...validBody,
        userId,
      },
    });

    await changePasswordController(req, res, next);

    expect(changePassword).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        message: "Validation failed.",
      }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it("forwards service errors to the error handler", async () => {
    const serviceError = new Error("Password change failed");
    changePassword.mockRejectedValue(serviceError);

    const { req, res, next } = createMocks();

    await changePasswordController(req, res, next);

    expect(next).toHaveBeenCalledWith(serviceError);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it("uses the authenticated user and session rather than request-body values", async () => {
    const { req, res, next } = createMocks({
      body: {
        ...validBody,
        userId: "33333333-3333-4333-8333-333333333333",
      },
    });

    await changePasswordController(req, res, next);

    // Strict schema validation rejects the extra userId field.
    expect(changePassword).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
  });

  it("passes null metadata when IP and user agent are unavailable", async () => {
    const { req, res, next } = createMocks({
      ip: null,
      userAgent: null,
    });

    await changePasswordController(req, res, next);

    expect(changePassword).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        currentSessionId: sessionId,
        ipAddress: null,
        userAgent: null,
      }),
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });
});
