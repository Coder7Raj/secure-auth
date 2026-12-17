import { randomUUID } from "node:crypto";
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
  requirePermission: vi.fn(),
}));

let app;
let prisma;
let testUser;

const databaseUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : null;

if (
  !databaseUrl ||
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.port !== "5540" ||
  databaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Integration tests require secure_auth_test on localhost:5540",
  );
}

async function loadApp() {
  vi.resetModules();

  vi.doMock("../../src/common/middleware/require-auth.js", () => ({
    requireAuth: mocks.requireAuth,
  }));

  vi.doMock("../../src/common/middleware/require-permission.js", () => ({
    requirePermission: mocks.requirePermission,
  }));

  vi.doMock("../../src/common/middleware/require-same-origin.js", () => ({
    requireSameOrigin: (req, res, next) => {
      const origin = req.get("Origin");

      if (
        ["GET", "HEAD", "OPTIONS"].includes(req.method) ||
        origin === "http://localhost:5173"
      ) {
        return next();
      }

      return next({
        name: "AppError",
        message: "Invalid or missing request origin",
        statusCode: 403,
      });
    },
  }));

  const module = await import("../../src/app.js");

  app = module.default;
}

describe("GET /api/v1/users/me", () => {
  beforeAll(async () => {
    ({ prisma } = await import("../../src/lib/prisma.js"));
    await prisma.$connect();
    testUser = await prisma.user.create({
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        email: `user-routes-test-${randomUUID()}@example.com`,
        passwordHash: "integration-test-only",
        firstName: "Test",
        lastName: "User",
        status: "ACTIVE",
      },
    });
  });

  afterAll(async () => {
    try {
      if (testUser) {
        await prisma.user.delete({ where: { id: testUser.id } });
      }
    } finally {
      await prisma?.$disconnect();
    }
  });

  beforeEach(async () => {
    vi.clearAllMocks();

    mocks.requireAuth.mockImplementation((req, res, next) => {
      req.auth = {
        userId: "11111111-1111-4111-8111-111111111111",
        sessionId: "22222222-2222-4222-8222-222222222222",
      };

      next();
    });

    mocks.requirePermission.mockImplementation(() => {
      return (req, res, next) => next();
    });

    await loadApp();
  });

  it("should return the authenticated user's ID", async () => {
    const response = await request(app)
      .get("/api/v1/users/me")
      .set("Origin", "http://localhost:5173")
      .expect(200);

    expect(response.body).toEqual({
      success: true,
      data: {
        user: {
          id: testUser.id,
          email: testUser.email,
          firstName: "Test",
          lastName: "User",
          status: "ACTIVE",
          emailVerifiedAt: null,
          createdAt: expect.any(String),
          roles: [],
          permissions: [],
        },
      },
    });
  });

  it("should require the correct permission", async () => {
    expect(mocks.requirePermission).toHaveBeenCalledWith("profile:read:self");

    await request(app)
      .get("/api/v1/users/me")
      .set("Origin", "http://localhost:5173")
      .expect(200);
  });

  it("should reject unauthenticated requests", async () => {
    mocks.requireAuth.mockImplementation((req, res, next) => {
      next({
        name: "AppError",
        message: "Authentication required",
        statusCode: 401,
      });
    });

    const response = await request(app)
      .get("/api/v1/users/me")
      .set("Origin", "http://localhost:5173")
      .expect(401);

    expect(response.body.success).toBe(false);
  });

  it("should reject requests without the required permission", async () => {
    // Configure the factory before loading the app.
    mocks.requirePermission.mockImplementation(() => {
      return (req, res, next) => {
        next({
          name: "AppError",
          message: "Insufficient permissions",
          statusCode: 403,
        });
      };
    });

    // Rebuild the route with the rejecting middleware.
    await loadApp();

    const response = await request(app)
      .get("/api/v1/users/me")
      .set("Origin", "http://localhost:5173")
      .expect(403);

    expect(response.body.success).toBe(false);
  });
});
