import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  logoutController: vi.fn(),
}));

let app;

async function loadApp() {
  vi.resetModules();

  vi.doMock("../../src/common/middleware/require-auth.js", () => ({
    requireAuth: mocks.requireAuth,
  }));

  vi.doMock("../../src/modules/auth/controllers/logout.controller.js", () => ({
    logoutController: mocks.logoutController,
  }));

  const module = await import("../../src/app.js");

  app = module.default;
}

describe("Production app CSRF integration", () => {
  beforeAll(async () => {
    await loadApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.requireAuth.mockImplementation((req, res, next) => {
      req.auth = {
        userId: "11111111-1111-4111-8111-111111111111",
        sessionId: "22222222-2222-4222-8222-222222222222",
      };

      next();
    });

    mocks.logoutController.mockImplementation((req, res) => {
      return res.status(200).json({
        success: true,
        message: "Logout controller reached",
      });
    });
  });

  afterAll(() => {
    vi.doUnmock("../../src/common/middleware/require-auth.js");

    vi.doUnmock("../../src/modules/auth/controllers/logout.controller.js");

    vi.resetModules();
  });

  it("should allow a trusted-origin logout request", async () => {
    const response = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(response.body).toEqual({
      success: true,
      message: "Logout controller reached",
    });

    expect(mocks.requireAuth).toHaveBeenCalledOnce();
    expect(mocks.logoutController).toHaveBeenCalledOnce();
  });

  it("should reject an untrusted-origin logout request before authentication", async () => {
    const response = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", "https://malicious.example.com")
      .expect(403);

    expect(response.body.success).toBe(false);

    expect(mocks.requireAuth).not.toHaveBeenCalled();
    expect(mocks.logoutController).not.toHaveBeenCalled();
  });

  it("should reject a logout request without an Origin header", async () => {
    const response = await request(app).post("/api/v1/auth/logout").expect(403);

    expect(response.body.success).toBe(false);

    expect(mocks.requireAuth).not.toHaveBeenCalled();
    expect(mocks.logoutController).not.toHaveBeenCalled();
  });

  it("should allow safe GET requests without an Origin header", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    expect(response.body.success).toBe(true);

    expect(mocks.requireAuth).not.toHaveBeenCalled();
    expect(mocks.logoutController).not.toHaveBeenCalled();
  });
});
