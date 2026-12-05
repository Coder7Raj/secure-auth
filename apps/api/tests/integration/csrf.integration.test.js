import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let app;

describe("CSRF protection — HTTP integration", () => {
  beforeAll(async () => {
    vi.resetModules();

    const { default: express } = await import("express");
    const { requireSameOrigin } =
      await import("../../src/common/middleware/require-same-origin.js");
    const { errorHandler } =
      await import("../../src/common/middleware/error-handler.js");

    const testApp = express();

    testApp.use("/api/v1", requireSameOrigin);

    // Test-only state-changing endpoint.
    testApp.post("/api/v1/csrf-probe", (req, res) => {
      res.status(200).json({ success: true });
    });

    testApp.use(errorHandler);

    app = testApp;
  });

  afterAll(() => {
    vi.resetModules();
  });

  it("should allow a POST request from the trusted origin", async () => {
    const response = await request(app)
      .post("/api/v1/csrf-probe")
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(response.body).toEqual({ success: true });
  });

  it("should reject a POST request from an untrusted origin", async () => {
    const response = await request(app)
      .post("/api/v1/csrf-probe")
      .set("Origin", "https://malicious.example.com")
      .expect(403);

    expect(response.body.success).toBe(false);
  });

  it("should reject a POST request without an Origin header", async () => {
    const response = await request(app).post("/api/v1/csrf-probe").expect(403);

    expect(response.body.success).toBe(false);
  });
});
