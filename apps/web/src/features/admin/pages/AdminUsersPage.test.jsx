// /* global describe, it, expect, vi, beforeEach */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminService } from "../../../services/admin.service.js";
import AdminUsersPage from "./AdminUsersPage.jsx";

vi.mock("../../../services/admin.service.js", () => ({
  adminService: {
    listUsers: vi.fn(),
  },
}));

vi.mock("../../../lib/axios.js", () => ({
  getApiError: vi.fn(() => ({
    message: "Unable to load users.",
  })),
}));

const USERS = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    firstName: "John",
    lastName: "Doe",
    email: "john@example.com",
    status: "ACTIVE",
    emailVerifiedAt: "2026-01-01T10:00:00.000Z",
    lastLoginAt: "2026-01-02T10:00:00.000Z",
    createdAt: "2026-01-01T09:00:00.000Z",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    firstName: null,
    lastName: null,
    email: "pending@example.com",
    status: "PENDING_VERIFICATION",
    emailVerifiedAt: null,
    lastLoginAt: null,
    createdAt: "2026-01-03T09:00:00.000Z",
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
      <AdminUsersPage />
    </MemoryRouter>,
  );
}

async function renderLoadedPage(data = USERS, pagination = PAGINATION) {
  renderPage();

  expect(await screen.findByText("john@example.com")).toBeInTheDocument();

  await waitFor(() => {
    expect(adminService.listUsers).toHaveBeenCalled();
  });

  return { data, pagination };
}

describe("AdminUsersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    adminService.listUsers.mockResolvedValue({
      data: USERS,
      pagination: PAGINATION,
    });
  });

  it("shows a loading state while users are being fetched", () => {
    adminService.listUsers.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText("Loading users...")).toBeInTheDocument();
  });

  it("loads and displays registered users", async () => {
    renderPage();

    expect(await screen.findByText("john@example.com")).toBeInTheDocument();

    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();

    expect(screen.getByText("pending@example.com")).toBeInTheDocument();
    expect(screen.getByText("Unnamed user")).toBeInTheDocument();
    expect(screen.getByText("Not verified")).toBeInTheDocument();

    expect(screen.getAllByRole("link", { name: "View details" })).toHaveLength(
      2,
    );

    expect(adminService.listUsers).toHaveBeenCalledWith(
      {
        page: 1,
        limit: 20,
        sortBy: "createdAt",
        sortOrder: "desc",
      },
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("searches users using the submitted search term", async () => {
    await renderLoadedPage();

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Search users",
      }),
      {
        target: { value: "  john@example.com  " },
      },
    );

    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 20,
          sortBy: "createdAt",
          sortOrder: "desc",
          search: "john@example.com",
        },
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });
  });

  it("filters users by status", async () => {
    await renderLoadedPage();

    fireEvent.change(
      screen.getByRole("combobox", { name: "Filter by status" }),
      {
        target: { value: "SUSPENDED" },
      },
    );

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 20,
          sortBy: "createdAt",
          sortOrder: "desc",
          status: "SUSPENDED",
        },
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });
  });

  it("changes sorting and sort direction", async () => {
    await renderLoadedPage();

    fireEvent.change(screen.getByRole("combobox", { name: "Sort users by" }), {
      target: { value: "email" },
    });

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sortBy: "email",
          sortOrder: "desc",
        }),
        expect.any(Object),
      );
    });

    fireEvent.change(screen.getByRole("combobox", { name: "Sort direction" }), {
      target: { value: "asc" },
    });

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sortBy: "email",
          sortOrder: "asc",
        }),
        expect.any(Object),
      );
    });
  });

  it("changes page size and resets to the first page", async () => {
    adminService.listUsers.mockResolvedValue({
      data: USERS,
      pagination: {
        ...PAGINATION,
        page: 2,
        hasPreviousPage: true,
        hasNextPage: true,
        totalPages: 3,
      },
    });

    renderPage();

    await screen.findByText("john@example.com");

    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
        expect.any(Object),
      );
    });

    fireEvent.change(screen.getByRole("combobox", { name: "Rows" }), {
      target: { value: "50" },
    });

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          limit: 50,
        }),
        expect.any(Object),
      );
    });
  });

  it("clears search and filters", async () => {
    await renderLoadedPage();

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Search users",
      }),
      {
        target: { value: "john" },
      },
    );

    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "john" }),
        expect.any(Object),
      );
    });

    fireEvent.change(
      screen.getByRole("combobox", { name: "Filter by status" }),
      {
        target: { value: "ACTIVE" },
      },
    );

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: "ACTIVE" }),
        expect.any(Object),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(screen.getByRole("textbox", { name: "Search users" })).toHaveValue(
      "",
    );

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 20,
          sortBy: "createdAt",
          sortOrder: "desc",
        },
        expect.any(Object),
      );
    });
  });

  it("refreshes the user list", async () => {
    await renderLoadedPage();

    const initialCalls = adminService.listUsers.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => {
      expect(adminService.listUsers).toHaveBeenCalledTimes(initialCalls + 1);
    });
  });

  it("shows an empty state when no users match", async () => {
    adminService.listUsers.mockResolvedValue({
      data: [],
      pagination: {
        ...PAGINATION,
        totalItems: 0,
        totalPages: 0,
      },
    });

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "No users found" }),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Try changing your search or filters."),
    ).toBeInTheDocument();
  });

  it("displays an API error and allows retrying", async () => {
    adminService.listUsers
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({
        data: USERS,
        pagination: PAGINATION,
      });

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load users.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("john@example.com")).toBeInTheDocument();

    expect(adminService.listUsers).toHaveBeenCalledTimes(2);
  });
});
