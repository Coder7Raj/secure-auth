import { beforeEach, describe, expect, it, vi } from "vitest";

const { forgotPassword } = vi.hoisted(() => ({
  forgotPassword: vi.fn(),
}));

vi.mock("../services/forgot-password.service.js", () => ({
  forgotPassword,
}));

import { forgotPasswordController } from "./forgot-password.controller.js";

describe("forgotPasswordController", () => {
  let req;
  let res;
  let next;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      body: {
        email: "USER@EXAMPLE.COM",
      },
    };

    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    next = vi.fn();

    forgotPassword.mockResolvedValue(undefined);
  });

  it("returns a generic success response for a valid request", async () => {
    await forgotPasswordController(req, res, next);

    expect(forgotPassword).toHaveBeenCalledWith("user@example.com");

    expect(res.status).toHaveBeenCalledWith(200);

    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message:
        "If an account exists with that email, a password reset link will be sent.",
    });

    expect(next).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid email", async () => {
    req.body.email = "invalid-email";

    await forgotPasswordController(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        message: "Validation failed.",
        errors: expect.any(Array),
      }),
    );

    expect(forgotPassword).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 400 when an unexpected field is supplied", async () => {
    req.body.password = "unexpected";

    await forgotPasswordController(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(forgotPassword).not.toHaveBeenCalled();
  });

  it("forwards service errors to the error handler", async () => {
    const serviceError = new Error("Email provider unavailable");

    forgotPassword.mockRejectedValue(serviceError);

    await forgotPasswordController(req, res, next);

    expect(next).toHaveBeenCalledWith(serviceError);
    expect(res.status).not.toHaveBeenCalled();
  });
});
