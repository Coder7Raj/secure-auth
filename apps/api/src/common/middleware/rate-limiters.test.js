import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createRateLimiter } from "./rate-limiters.js";

function createTestApp({ limit = 2, skipSuccessfulRequests = false } = {}) {
  const app = express();

  app.use(
    createRateLimiter({
      windowMs: 60 * 1000,
      limit,
      skipSuccessfulRequests,
      skipInTest: false,
    }),
  );

  app.get("/", (req, res) => {
    const successful = req.query.result === "success";

    return res.status(successful ? 200 : 401).json({
      success: successful,
    });
  });

  return app;
}

describe("Rate limiter middleware", () => {
  it("allows requests within the configured limit", async () => {
    const app = createTestApp({ limit: 2 });

    const firstResponse = await request(app).get("/");
    const secondResponse = await request(app).get("/");

    expect(firstResponse.status).toBe(401);
    expect(secondResponse.status).toBe(401);
  });

  it("returns 429 when the request limit is exceeded", async () => {
    const app = createTestApp({ limit: 2 });

    await request(app).get("/");
    await request(app).get("/");

    const response = await request(app).get("/");

    expect(response.status).toBe(429);

    expect(response.body).toEqual({
      success: false,
      message: "Too many requests. Please try again later.",
    });

    expect(response.headers["retry-after"]).toBeDefined();
    expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);

    expect(response.headers["ratelimit"]).toBeDefined();
  });

  it("does not count successful requests when skipSuccessfulRequests is enabled", async () => {
    const app = createTestApp({
      limit: 2,
      skipSuccessfulRequests: true,
    });

    // Successful requests should not consume the allowance.
    const successOne = await request(app).get("/?result=success");
    const successTwo = await request(app).get("/?result=success");

    expect(successOne.status).toBe(200);
    expect(successTwo.status).toBe(200);

    // Failed requests should consume the allowance.
    const failureOne = await request(app).get("/");
    const failureTwo = await request(app).get("/");

    expect(failureOne.status).toBe(401);
    expect(failureTwo.status).toBe(401);

    // The next failed request should be blocked.
    const blockedResponse = await request(app).get("/");

    expect(blockedResponse.status).toBe(429);
  });
});
