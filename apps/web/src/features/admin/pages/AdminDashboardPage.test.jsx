// /* global describe, it, expect, vi, beforeEach */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminService } from "../../../services/admin.service.js";
import AdminDashboardPage from "./AdminDashboardPage.jsx";

vi.mock("../../../services/admin.service.js", () => ({
  adminService: {
    getDashboard: vi.fn(),
  },
}));

const DASHBOARD_DATA = {
  period: {
    days: 30,
  },
  users: {
    total: 120,
    newUsers: 15,
    byStatus: {
      ACTIVE: 100,
      SUSPENDED: 5,
      DISABLED: 10,
      PENDING_VERIFICATION: 5,
    },
  },
  sessions: {
    total: 80,
    active: 60,
    revoked: 20,
  },
  loginActivity: {
    total: 250,
    successful: 220,
    failed: 30,
    successRate: 88,
  },
  audit: {
    totalEvents: 45,
    securityEvents: [
      {
        action: "USER_STATUS_CHANGED",
        count: 5,
      },
      {
        action: "REFRESH_TOKEN_REUSE_DETECTED",
        count: 2,
      },
    ],
  },
  trends: {
    registrations: [
      { date: "2026-12-01", count: 5 },
      { date: "2026-12-02", count: 8 },
    ],
    logins: [
      { date: "2026-12-01", successful: 20, failed: 3 },
      { date: "2026-12-02", successful: 30, failed: 5 },
    ],
  },
  generatedAt: "2026-12-18T03:00:00.000Z",
};

function renderPage() {
  return render(<AdminDashboardPage />);
}

describe("AdminDashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    adminService.getDashboard.mockResolvedValue({
      data: DASHBOARD_DATA,
    });
  });

  it("shows loading state while dashboard data is loading", () => {
    adminService.getDashboard.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText("Loading admin dashboard...")).toBeInTheDocument();
  });

  it("loads and displays dashboard statistics", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "Admin dashboard",
      }),
    ).toBeInTheDocument();

    expect(screen.getByText("Total users")).toBeInTheDocument();
    expect(screen.getAllByText("Active sessions").length).toBeGreaterThan(0);
    expect(screen.getByText("Login attempts")).toBeInTheDocument();
    expect(screen.getByText("Audit events")).toBeInTheDocument();

    expect(screen.getByText("120")).toBeInTheDocument();
    expect(screen.getAllByText("60").length).toBeGreaterThan(0);
    expect(screen.getAllByText("250").length).toBeGreaterThan(0);
    expect(screen.getByText("45")).toBeInTheDocument();

    expect(screen.getByText("15 new users in this period")).toBeInTheDocument();
    expect(screen.getByText("80 total sessions")).toBeInTheDocument();
    expect(screen.getByText("88% success rate")).toBeInTheDocument();
  });

  it("requests the default reporting period of 30 days", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Admin dashboard",
    });

    expect(adminService.getDashboard).toHaveBeenCalledWith(
      { days: 30 },
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("reloads dashboard data when reporting period changes", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Admin dashboard",
    });

    fireEvent.change(
      screen.getByRole("combobox", {
        name: "Reporting period",
      }),
      {
        target: { value: "90" },
      },
    );

    await waitFor(() => {
      expect(adminService.getDashboard).toHaveBeenLastCalledWith(
        { days: 90 },
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });
  });

  it("displays account status breakdown", async () => {
    renderPage();

    await screen.findByText("ACTIVE");

    expect(screen.getByText("SUSPENDED")).toBeInTheDocument();
    expect(screen.getByText("DISABLED")).toBeInTheDocument();
    expect(screen.getByText("PENDING VERIFICATION")).toBeInTheDocument();
  });

  it("displays session and login activity details", async () => {
    renderPage();

    await screen.findByRole("heading", {
      name: "Admin dashboard",
    });

    expect(screen.getByText("Total sessions")).toBeInTheDocument();
    expect(screen.getByText("Revoked sessions")).toBeInTheDocument();
    expect(screen.getByText("Total attempts")).toBeInTheDocument();
    expect(screen.getAllByText("Successful").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
  });

  it("displays security events", async () => {
    renderPage();

    expect(await screen.findByText("USER_STATUS_CHANGED")).toBeInTheDocument();

    expect(
      screen.getByText("REFRESH_TOKEN_REUSE_DETECTED"),
    ).toBeInTheDocument();
  });

  it("displays registration and login trends", async () => {
    renderPage();

    expect(await screen.findByText("Registration trend")).toBeInTheDocument();

    expect(screen.getByText("Daily login trend")).toBeInTheDocument();

    expect(screen.getAllByText("2026-12-01").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2026-12-02").length).toBeGreaterThan(0);
  });

  it("shows empty states when trend and security data are absent", async () => {
    adminService.getDashboard.mockResolvedValueOnce({
      data: {
        ...DASHBOARD_DATA,
        users: {
          ...DASHBOARD_DATA.users,
          byStatus: {},
        },
        audit: {
          totalEvents: 0,
          securityEvents: [],
        },
        trends: {
          registrations: [],
          logins: [],
        },
      },
    });

    renderPage();

    expect(
      await screen.findByText("No account status data available."),
    ).toBeInTheDocument();

    expect(
      screen.getByText("No security events recorded in this period."),
    ).toBeInTheDocument();

    expect(
      screen.getByText("No registration trend data available."),
    ).toBeInTheDocument();

    expect(
      screen.getByText("No login trend data available."),
    ).toBeInTheDocument();
  });

  it("shows a fallback when dashboard data is unavailable", async () => {
    adminService.getDashboard.mockResolvedValueOnce({
      data: null,
    });

    renderPage();

    expect(
      await screen.findByText("No dashboard data available."),
    ).toBeInTheDocument();
  });

  it("displays the API error and allows retrying", async () => {
    adminService.getDashboard
      .mockRejectedValueOnce({
        response: {
          data: {
            message: "Dashboard service unavailable.",
          },
        },
      })
      .mockResolvedValueOnce({
        data: DASHBOARD_DATA,
      });

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Dashboard service unavailable.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("heading", {
        name: "Admin dashboard",
      }),
    ).toBeInTheDocument();

    expect(adminService.getDashboard).toHaveBeenCalledTimes(2);
  });

  it("uses a fallback error message when the API provides no message", async () => {
    adminService.getDashboard.mockRejectedValueOnce(new Error("Network error"));

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load the admin dashboard.",
    );
  });
});
