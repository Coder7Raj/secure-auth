import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminService } from "../../../services/admin.service.js";
import AdminRolesPermissionsPage from "./AdminRolesPermissionsPage.jsx";

const { mockUseAuth } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
}));

vi.mock("../../../services/admin.service.js", () => ({
  adminService: {
    listRoles: vi.fn(),
    getRole: vi.fn(),
    listPermissions: vi.fn(),
  },
}));

vi.mock("../../auth/context/auth-context.js", () => ({
  useAuth: mockUseAuth,
}));

const ROLES = [
  {
    id: "role-user",
    name: "USER",
    description: "Standard user role",
    isSystem: true,
    _count: { users: 10 },
  },
  {
    id: "role-admin",
    name: "ADMIN",
    description: "Administrator role",
    isSystem: true,
    _count: { users: 2 },
  },
];

const USER_ROLE = {
  roleId: "role-user",
  name: "USER",
  description: "Standard user role",
  isSystem: true,
  _count: { users: 10 },
  permissions: [
    {
      id: "permission-1",
      key: "profile:read:self",
      description: "Read own profile",
    },
  ],
};

const ADMIN_ROLE = {
  roleId: "role-admin",
  name: "ADMIN",
  description: "Administrator role",
  isSystem: true,
  _count: { users: 2 },
  permissions: [
    {
      id: "permission-2",
      key: "users:read:any",
      description: "Read all users",
    },
    {
      id: "permission-3",
      key: "audit-logs:read:any",
      description: "Read audit logs",
    },
  ],
};

const PERMISSIONS = [
  {
    id: "permission-1",
    key: "profile:read:self",
    description: "Read own profile",
  },
  {
    id: "permission-2",
    key: "users:read:any",
    description: "Read all users",
  },
  {
    id: "permission-3",
    key: "audit-logs:read:any",
    description: "Read audit logs",
  },
  {
    id: "permission-4",
    key: "roles:read:any",
    description: "Read roles",
  },
];

function renderPage(permissions = ["roles:read:any", "permissions:read:any"]) {
  mockUseAuth.mockReturnValue({
    user: {
      permissions,
    },
    status: "authenticated",
    isAuthenticated: true,
    isLoading: false,
    error: null,
  });

  return render(
    <MemoryRouter>
      <AdminRolesPermissionsPage />
    </MemoryRouter>,
  );
}

async function renderLoadedPage(permissions) {
  renderPage(permissions);

  expect(
    await screen.findByRole("heading", { name: "Roles & Permissions" }),
  ).toBeInTheDocument();

  await screen.findByRole("heading", { name: "USER" });
}

describe("AdminRolesPermissionsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseAuth.mockReturnValue({
      user: {
        permissions: ["roles:read:any", "permissions:read:any"],
      },
    });

    adminService.listRoles.mockResolvedValue({
      data: ROLES,
    });

    adminService.listPermissions.mockResolvedValue({
      data: PERMISSIONS,
    });

    adminService.getRole.mockImplementation(async (roleId) => ({
      data: roleId === "role-admin" ? ADMIN_ROLE : USER_ROLE,
    }));
  });

  it("shows a loading state while roles are being fetched", () => {
    adminService.listRoles.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(
      screen.getByText("Loading roles and permissions..."),
    ).toBeInTheDocument();
  });

  it("loads roles and the permission catalog", async () => {
    await renderLoadedPage();

    expect(screen.getByText("Available roles")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    expect(adminService.listRoles).toHaveBeenCalledTimes(1);
    expect(adminService.listPermissions).toHaveBeenCalledTimes(1);

    expect(adminService.getRole).toHaveBeenCalledWith("role-user");
  });

  it("displays selected role details and assigned permissions", async () => {
    await renderLoadedPage();

    expect(await screen.findAllByText("profile:read:self")).not.toHaveLength(0);

    expect(screen.getAllByText("Assigned").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Read own profile").length).toBeGreaterThan(0);

    expect(screen.getByText("Assigned users")).toBeInTheDocument();
    expect(screen.getByText("Assigned permissions")).toBeInTheDocument();
  });

  it("loads another role when selected", async () => {
    await renderLoadedPage();

    fireEvent.click(screen.getByRole("button", { name: /ADMIN/ }));

    expect(
      (await screen.findAllByText("users:read:any")).length,
    ).toBeGreaterThan(0);

    expect(adminService.getRole).toHaveBeenLastCalledWith("role-admin");
    expect(screen.getAllByText("audit-logs:read:any").length).toBeGreaterThan(
      0,
    );
  });

  it("loads another role when selected", async () => {
    await renderLoadedPage();

    fireEvent.click(screen.getByRole("button", { name: /ADMIN/ }));

    expect(
      (await screen.findAllByText("users:read:any")).length,
    ).toBeGreaterThan(0);

    expect(adminService.getRole).toHaveBeenLastCalledWith("role-admin");
    expect(screen.getAllByText("audit-logs:read:any").length).toBeGreaterThan(
      0,
    );
  });

  it("loads the permission catalog only when authorized", async () => {
    await renderLoadedPage(["roles:read:any"]);

    expect(adminService.listRoles).toHaveBeenCalledTimes(1);
    expect(adminService.listPermissions).not.toHaveBeenCalled();

    expect(screen.queryByText("Permission catalog")).not.toBeInTheDocument();

    expect(screen.getByText("Permission definitions")).toBeInTheDocument();

    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("groups the permission catalog by resource", async () => {
    await renderLoadedPage(["roles:read:any", "permissions:read:any"]);

    expect(await screen.findByText("Permission catalog")).toBeInTheDocument();

    expect(screen.getAllByText("Profile").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Users").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Audit Logs").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Roles").length).toBeGreaterThan(0);

    expect(screen.getAllByText("Assigned").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not assigned").length).toBeGreaterThan(0);
  });

  it("shows a fallback when a role has no permissions", async () => {
    adminService.getRole.mockResolvedValue({
      data: {
        ...USER_ROLE,
        permissions: [],
      },
    });

    await renderLoadedPage();

    expect(
      await screen.findByText("No permissions assigned to this role."),
    ).toBeInTheDocument();
  });

  it("shows an empty state when no roles exist", async () => {
    adminService.listRoles.mockResolvedValue({
      data: [],
    });

    renderPage();

    expect(
      await screen.findByText("Select a role to view its details."),
    ).toBeInTheDocument();

    expect(adminService.getRole).not.toHaveBeenCalled();
  });

  it("displays a role loading error", async () => {
    adminService.listRoles.mockRejectedValue(new Error("Network error"));

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load roles and permissions.",
    );

    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("displays the API error message when available", async () => {
    adminService.listRoles.mockRejectedValue({
      response: {
        data: {
          message: "Access denied.",
        },
      },
    });

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Access denied.",
    );
  });

  it("retries loading roles without reloading the application", async () => {
    adminService.listRoles
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({ data: ROLES });

    renderPage();

    expect(await screen.findByRole("alert")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("heading", { name: "Roles & Permissions" }),
    ).toBeInTheDocument();

    expect(adminService.listRoles).toHaveBeenCalledTimes(2);
  });

  it("displays role detail errors separately", async () => {
    adminService.getRole.mockRejectedValue({
      response: {
        data: {
          message: "Unable to retrieve this role.",
        },
      },
    });

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to retrieve this role.",
    );
  });

  it("shows the back-to-dashboard navigation link", async () => {
    await renderLoadedPage();

    expect(
      screen.getByRole("link", {
        name: "Back to admin dashboard",
      }),
    ).toHaveAttribute("href", "/admin/dashboard");
  });
});
