import { describe, expect, it } from "vitest";

import { buildDailyTrends } from "./dashboard-trends.js";

describe("buildDailyTrends", () => {
  it("fills missing registration and login dates with zero", () => {
    const result = buildDailyTrends({
      startDate: new Date("2026-12-16T00:00:00.000Z"),
      endDate: new Date("2026-12-18T23:59:59.000Z"),

      registrations: [
        {
          date: new Date("2026-12-16T00:00:00.000Z"),
          count: 3,
        },
        {
          date: new Date("2026-12-18T00:00:00.000Z"),
          count: 5,
        },
      ],

      loginActivity: [
        {
          date: new Date("2026-12-16T00:00:00.000Z"),
          successful: 8,
          failed: 2,
        },
      ],
    });

    expect(result.registrations).toEqual([
      { date: "2026-12-16", count: 3 },
      { date: "2026-12-17", count: 0 },
      { date: "2026-12-18", count: 5 },
    ]);

    expect(result.logins).toEqual([
      { date: "2026-12-16", successful: 8, failed: 2 },
      { date: "2026-12-17", successful: 0, failed: 0 },
      { date: "2026-12-18", successful: 0, failed: 0 },
    ]);
  });

  it("handles a month boundary", () => {
    const result = buildDailyTrends({
      startDate: new Date("2026-12-31T12:00:00.000Z"),
      endDate: new Date("2027-01-01T12:00:00.000Z"),
      registrations: [],
      loginActivity: [],
    });

    expect(result.registrations).toEqual([
      { date: "2026-12-31", count: 0 },
      { date: "2027-01-01", count: 0 },
    ]);
  });

  it("returns empty arrays for invalid reporting ranges", () => {
    const result = buildDailyTrends({
      startDate: new Date("2026-12-19T00:00:00.000Z"),
      endDate: new Date("2026-12-18T00:00:00.000Z"),
      registrations: [],
      loginActivity: [],
    });

    expect(result.registrations).toEqual([]);
    expect(result.logins).toEqual([]);
  });
});
