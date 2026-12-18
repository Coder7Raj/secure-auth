// /* global describe, it, expect, vi, beforeEach */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminService } from "../../../services/admin.service.js";
import AdminAuditLogsPage from "./AdminAuditLogsPage.jsx";

vi.mock("../../../services/admin.service", () => ({
  adminService: {
    listAuditLogs: vi.fn(),
  },
}));

const ACTOR_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";

const LOGS = [
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    action: "USER_STATUS_CHANGED",
    resource: "USER",
    resourceId: TARGET_ID,
    actorUserId: ACTOR_ID,
    targetUserId: TARGET_ID,
    actor: {
      email: "admin@example.com",
    },
    target: {
      email: "user@example.com",
    },
    ipAddress: "127.0.0.1",
    userAgent: "Mozilla/5.0 Test Browser",
    metadata: {
      previousStatus: "ACTIVE",
      newStatus: "SUSPENDED",
    },
    createdAt: "2026-12-18T08:00:00.000Z",
  },
  {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    action: "REFRESH_TOKEN_REUSE_DETECTED",
    resource: "SESSION",
    resourceId: null,
    actorUserId: null,
    targetUserId: null,
    actor: null,
    target: null,
    ipAddress: null,
    userAgent: null,
    metadata: null,
    createdAt: "2026-12-17T08:00:00.000Z",
  },
];

const PAGINATION = {
  page: 1,
  limit: 20,
  totalItems: 2,
  totalPages: 1,
  hasPreviousPage: false,
  hasNextPage: false,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminAuditLogsPage />
    </MemoryRouter>,
  );
}

describe("AdminAuditLogsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    adminService.listAuditLogs.mockResolvedValue({
      data: LOGS,
      pagination: PAGINATION,
    });
  });

  it("shows loading state while audit logs are fetched", () => {
    adminService.listAuditLogs.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText("Loading audit logs...")).toBeInTheDocument();
  });

  it("loads and displays audit records", async () => {
    renderPage();

    expect(await screen.findByText("USER_STATUS_CHANGED")).toBeInTheDocument();

    expect(
      screen.getByText("REFRESH_TOKEN_REUSE_DETECTED"),
    ).toBeInTheDocument();

    expect(screen.getByText("admin@example.com")).toBeInTheDocument();
    expect(screen.getByText("user@example.com")).toBeInTheDocument();
    expect(screen.getByText("127.0.0.1")).toBeInTheDocument();

    expect(screen.getByText("System / unknown")).toBeInTheDocument();

    expect(
      screen.getByRole("link", {
        name: "Back to admin dashboard",
      }),
    ).toHaveAttribute("href", "/admin/dashboard");
  });

  it("requests the default pagination and sort order", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    expect(adminService.listAuditLogs).toHaveBeenCalledWith(
      {
        page: 1,
        limit: 20,
        sortOrder: "desc",
      },
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("applies action and resource filters", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    fireEvent.change(screen.getByLabelText("Action"), {
      target: { value: "USER_STATUS_CHANGED" },
    });

    fireEvent.change(screen.getByLabelText("Resource"), {
      target: { value: "USER" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 20,
          sortOrder: "desc",
          action: "USER_STATUS_CHANGED",
          resource: "USER",
        },
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });
  });

  it("applies actor and target user ID filters", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    fireEvent.change(screen.getByLabelText("Actor user ID"), {
      target: { value: ACTOR_ID },
    });

    fireEvent.change(screen.getByLabelText("Target user ID"), {
      target: { value: TARGET_ID },
    });

    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 20,
          sortOrder: "desc",
          actorUserId: ACTOR_ID,
          targetUserId: TARGET_ID,
        },
        expect.any(Object),
      );
    });
  });

  it("applies date range filters", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    fireEvent.change(screen.getByLabelText("Start date"), {
      target: { value: "2026-12-01" },
    });

    fireEvent.change(screen.getByLabelText("End date"), {
      target: { value: "2026-12-18" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 20,
          sortOrder: "desc",
          startDate: "2026-12-01",
          endDate: "2026-12-18",
        },
        expect.any(Object),
      );
    });
  });

  it("rejects an invalid date range without making another request", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    const initialCalls = adminService.listAuditLogs.mock.calls.length;

    fireEvent.change(screen.getByLabelText("Start date"), {
      target: { value: "2026-12-18" },
    });

    fireEvent.change(screen.getByLabelText("End date"), {
      target: { value: "2026-12-01" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Start date cannot be later than end date.",
    );

    expect(adminService.listAuditLogs).toHaveBeenCalledTimes(initialCalls);
  });

  it("changes page size and resets pagination", async () => {
    adminService.listAuditLogs.mockResolvedValue({
      data: LOGS,
      pagination: {
        ...PAGINATION,
        page: 2,
        totalPages: 3,
        hasPreviousPage: true,
        hasNextPage: true,
      },
    });

    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    fireEvent.click(screen.getByRole("button", { name: /Next/ }));

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 2,
        }),
        expect.any(Object),
      );
    });

    fireEvent.change(screen.getByLabelText("Rows"), {
      target: { value: "50" },
    });

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          limit: 50,
        }),
        expect.any(Object),
      );
    });
  });

  it("changes sort order and resets pagination", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    fireEvent.change(screen.getByLabelText("Order"), {
      target: { value: "asc" },
    });

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          sortOrder: "asc",
        }),
        expect.any(Object),
      );
    });
  });

  it("clears applied filters", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    fireEvent.change(screen.getByLabelText("Action"), {
      target: { value: "USER_STATUS_CHANGED" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          action: "USER_STATUS_CHANGED",
        }),
        expect.any(Object),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(screen.getByLabelText("Action")).toHaveValue("");

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 20,
          sortOrder: "desc",
        },
        expect.any(Object),
      );
    });
  });

  it("refreshes audit logs", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    const initialCalls = adminService.listAuditLogs.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => {
      expect(adminService.listAuditLogs).toHaveBeenCalledTimes(
        initialCalls + 1,
      );
    });
  });

  it("displays metadata when expanded", async () => {
    renderPage();

    await screen.findByText("USER_STATUS_CHANGED");

    fireEvent.click(screen.getByText("View metadata"));

    expect(screen.getByText(/previousStatus/)).toBeInTheDocument();

    expect(screen.getByText(/SUSPENDED/)).toBeInTheDocument();
  });

  it("shows an empty state when no audit logs exist", async () => {
    adminService.listAuditLogs.mockResolvedValueOnce({
      data: [],
      pagination: {
        ...PAGINATION,
        totalItems: 0,
        totalPages: 0,
      },
    });

    renderPage();

    expect(await screen.findByText("No audit logs found")).toBeInTheDocument();
  });

  it("displays an API error and supports retry", async () => {
    adminService.listAuditLogs
      .mockRejectedValueOnce({
        response: {
          data: {
            message: "Audit service unavailable.",
          },
        },
      })
      .mockResolvedValueOnce({
        data: LOGS,
        pagination: PAGINATION,
      });

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Audit service unavailable.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("USER_STATUS_CHANGED")).toBeInTheDocument();

    expect(adminService.listAuditLogs).toHaveBeenCalledTimes(2);
  });

  it("uses the fallback error message when no API message exists", async () => {
    adminService.listAuditLogs.mockRejectedValueOnce(
      new Error("Network error"),
    );

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load audit logs. Please try again.",
    );
  });
});
