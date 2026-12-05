import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../config/env.js", () => ({
  env: {
    CLIENT_URL: "http://localhost:5173",
  },
}));

import { requireSameOrigin } from "./require-same-origin.js";

describe("requireSameOrigin middleware", () => {
  let req;
  let next;

  beforeEach(() => {
    req = {
      method: "POST",
      get: vi.fn((header) => {
        if (header.toLowerCase() === "origin") {
          return "http://localhost:5173";
        }

        return undefined;
      }),
    };

    next = vi.fn();
  });

  it("should allow requests from the configured frontend origin", () => {
    requireSameOrigin(req, {}, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith();
  });

  it("should reject requests from an untrusted origin", () => {
    req.get.mockReturnValue("https://malicious.example.com");

    requireSameOrigin(req, {}, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0][0].statusCode).toBe(403);
  });

  it("should reject requests with a missing Origin header", () => {
    req.get.mockReturnValue(undefined);

    requireSameOrigin(req, {}, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0][0].statusCode).toBe(403);
  });

  it("should reject null origins", () => {
    req.get.mockReturnValue("null");

    requireSameOrigin(req, {}, next);

    expect(next.mock.calls[0][0].statusCode).toBe(403);
  });

  it("should reject lookalike origins", () => {
    req.get.mockReturnValue("http://localhost:5173.malicious.example.com");

    requireSameOrigin(req, {}, next);

    expect(next.mock.calls[0][0].statusCode).toBe(403);
  });

  it.each(["GET", "HEAD", "OPTIONS"])(
    "should allow safe HTTP method %s without Origin",
    (method) => {
      req.method = method;
      req.get.mockReturnValue(undefined);

      requireSameOrigin(req, {}, next);

      expect(next).toHaveBeenCalledOnce();
      expect(next).toHaveBeenCalledWith();
    },
  );

  it("should reject a different port", () => {
    req.get.mockReturnValue("http://localhost:5174");

    requireSameOrigin(req, {}, next);

    expect(next.mock.calls[0][0].statusCode).toBe(403);
  });

  it("should reject a different protocol", () => {
    req.get.mockReturnValue("https://localhost:5173");

    requireSameOrigin(req, {}, next);

    expect(next.mock.calls[0][0].statusCode).toBe(403);
  });

  it("should reject malformed Origin values", () => {
    req.get.mockReturnValue("not-a-valid-origin");

    requireSameOrigin(req, {}, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0][0].statusCode).toBe(403);
  });

  it.each(["PUT", "PATCH", "DELETE"])(
    "should enforce origin validation for %s requests",
    (method) => {
      req.method = method;
      req.get.mockReturnValue(undefined);

      requireSameOrigin(req, {}, next);

      expect(next).toHaveBeenCalledOnce();
      expect(next.mock.calls[0][0].statusCode).toBe(403);
    },
  );
});
