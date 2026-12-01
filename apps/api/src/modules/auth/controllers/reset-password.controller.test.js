import { beforeEach, describe, expect, it, vi } from "vitest";

const { resetPassword } = vi.hoisted(() => ({
  resetPassword: vi.fn(),
}));

vi.mock("../services/password-reset.service.js", () => ({
  resetPassword,
}));

import { resetPasswordController } from "./reset-password.controller.js";

describe("resetPasswordController", () => {
  let req;
  let res;
  let next;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      body: {
        token: "a".repeat(43),
        password: "NewStrongPassword123",
      },
      ip: "127.0.0.1",
      get: vi.fn().mockReturnValue("Test User Agent"),
    };

    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    next = vi.fn();

    resetPassword.mockResolvedValue({
      success: true,
      passwordChangedAt: new Date(),
    });
  });

  it("resets the password and returns success", async () => {
    await resetPasswordController(req, res, next);

    expect(resetPassword).toHaveBeenCalledWith({
      token: "a".repeat(43),
      password: "NewStrongPassword123",
      ipAddress: "127.0.0.1",
      userAgent: "Test User Agent",
    });

    expect(res.status).toHaveBeenCalledWith(200);

    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message:
        "Password has been reset successfully. Please log in with your new password.",
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("returns 400 when the token is invalid", async () => {
    req.body.token = "invalid-token";

    await resetPasswordController(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        message: "Validation failed.",
        errors: expect.any(Array),
      }),
    );

    expect(resetPassword).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 400 when the password is shorter than 12 characters", async () => {
    req.body.password = "short";

    await resetPasswordController(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("returns 400 when the password exceeds 128 characters", async () => {
    req.body.password = "a".repeat(129);

    await resetPasswordController(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("rejects unexpected request properties", async () => {
    req.body.ipAddress = "192.168.1.1";

    await resetPasswordController(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("passes null metadata when request metadata is unavailable", async () => {
    req.ip = undefined;
    req.get.mockReturnValue(undefined);

    await resetPasswordController(req, res, next);

    expect(resetPassword).toHaveBeenCalledWith({
      token: "a".repeat(43),
      password: "NewStrongPassword123",
      ipAddress: null,
      userAgent: null,
    });
  });

  it("forwards service errors to the error handler", async () => {
    const serviceError = new Error("Invalid or expired password reset token.");

    resetPassword.mockRejectedValue(serviceError);

    await resetPasswordController(req, res, next);

    expect(next).toHaveBeenCalledWith(serviceError);
    expect(res.status).not.toHaveBeenCalled();
  });
});
