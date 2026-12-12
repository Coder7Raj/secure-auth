import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

const { prisma } = await import("../../src/lib/prisma.js");
const { getAdminDashboard } =
  await import("../../src/modules/admin/admin-dashboard.service.js");

describe("Admin dashboard integration", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("should return all dashboard sections", async () => {
    const result = await getAdminDashboard({ days: 30 });

    expect(result).toHaveProperty("generatedAt");
    expect(result).toHaveProperty("period");
    expect(result).toHaveProperty("users");
    expect(result).toHaveProperty("sessions");
    expect(result).toHaveProperty("loginActivity");
    expect(result).toHaveProperty("audit");
    expect(result).toHaveProperty("trends");
  });

  it("should return valid user status counts", async () => {
    const result = await getAdminDashboard();

    expect(result.users.total).toBeGreaterThanOrEqual(0);

    const statusTotal = Object.values(result.users.byStatus).reduce(
      (sum, count) => sum + count,
      0,
    );

    expect(statusTotal).toBe(result.users.total);
  });

  it("should calculate login success rate correctly", async () => {
    const result = await getAdminDashboard();

    const { total, successful, failed, successRate } = result.loginActivity;

    expect(total).toBe(successful + failed);

    expect(successRate).toBe(
      total === 0 ? 0 : Number(((successful / total) * 100).toFixed(2)),
    );
  });

  it("should return registration and login trends as arrays", async () => {
    const result = await getAdminDashboard();

    expect(Array.isArray(result.trends.registrations)).toBe(true);
    expect(Array.isArray(result.trends.logins)).toBe(true);
  });

  it("should respect the requested reporting period", async () => {
    const result = await getAdminDashboard({ days: 7 });

    expect(result.period.days).toBe(7);

    expect(result.period.startDate.getTime()).toBeLessThan(
      result.period.endDate.getTime(),
    );
  });

  it("should reject reporting periods outside the allowed range", async () => {
    await expect(getAdminDashboard({ days: 366 })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("should reject invalid query parameters", async () => {
    await expect(getAdminDashboard({ unexpected: true })).rejects.toMatchObject(
      {
        statusCode: 400,
      },
    );
  });
});
