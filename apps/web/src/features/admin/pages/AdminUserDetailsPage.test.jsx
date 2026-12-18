// /* global describe, it, expect, vi, beforeEach */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminService } from "../../../services/admin.service.js";
import { AuthContext } from "../../auth/context/auth-context.js";
import AdminUserDetailsPage from "./AdminUserDetailsPage.jsx";

vi.mock("../../../services/admin.service.js", () => ({
  adminService: {
    getUserDetails: vi.fn(),
    listRoles: vi.fn(),
    assignRole: vi.fn(),
    revokeRole: vi.fn(),
    updateUserStatus: vi.fn(),
  },
}));

const TARGET_USER_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_USER_ID = "22222222-2222-4222-8222-222222222222";

const USER_ROLE_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_ROLE_ID = "44444444-4444-4444-8444-444444444444";

const targetUserDetails = {
  user: {
    id: TARGET_USER_ID,
    email: "target@example.com",
    firstName: "Target",
    lastName: "User",
    status: "ACTIVE",
    emailVerifiedAt: new Date().toISOString(),
    passwordChangedAt: null,
    lastLoginAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    roles: [
      {
        id: USER_ROLE_ID,
        name: "USER",
        description: "Standard user",
        assignedAt: new Date().toISOString(),
        permissions: [
          {
            key: "profile:read:self",
            description: "Read own profile",
          },
        ],
      },
    ],
  },
  activeSessions: [],
  recentLoginAttempts: [],
  recentAuditLogs: [],
};

const availableRoles = [
  {
    id: USER_ROLE_ID,
    name: "USER",
    description: "Standard user",
  },
  {
    id: ADMIN_ROLE_ID,
    name: "ADMIN",
    description: "Administrator",
  },
];

const superAdmin = {
  id: ADMIN_USER_ID,
  roles: ["SUPER_ADMIN"],
  permissions: ["roles:read:any", "roles:assign:any"],
};

function renderPage(currentUser = superAdmin) {
  return render(
    <AuthContext.Provider value={{ user: currentUser }}>
      <MemoryRouter initialEntries={[`/admin/users/${TARGET_USER_ID}`]}>
        <Routes>
          <Route
            path="/admin/users/:userId"
            element={<AdminUserDetailsPage />}
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

async function renderLoadedPage(currentUser = superAdmin) {
  renderPage(currentUser);

  expect(
    await screen.findByRole("heading", { name: "User details" }),
  ).toBeInTheDocument();

  await screen.findByRole("heading", { name: "Assigned roles" });
}

describe("AdminUserDetailsPage role management", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    adminService.getUserDetails.mockResolvedValue({
      data: targetUserDetails,
    });

    adminService.listRoles.mockResolvedValue({
      data: availableRoles,
    });

    adminService.assignRole.mockResolvedValue({
      success: true,
    });

    adminService.revokeRole.mockResolvedValue({
      success: true,
    });
  });

  it("loads user details and available roles for an authorized super admin", async () => {
    await renderLoadedPage();

    expect(adminService.getUserDetails).toHaveBeenCalledWith(TARGET_USER_ID);

    expect(adminService.listRoles).toHaveBeenCalled();

    expect(
      await screen.findByRole("option", { name: "ADMIN" }),
    ).toBeInTheDocument();
  });

  it("assigns a role after confirmation", async () => {
    await renderLoadedPage();

    const roleSelect = await screen.findByRole("combobox");

    fireEvent.change(roleSelect, {
      target: { value: ADMIN_ROLE_ID },
    });

    fireEvent.click(screen.getByRole("button", { name: "Assign role" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();

    expect(
      screen.getByText(
        "Are you sure you want to assign the ADMIN role to this user?",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(adminService.assignRole).toHaveBeenCalledWith(
        TARGET_USER_ID,
        ADMIN_ROLE_ID,
      );
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Role assigned successfully.",
    );

    await waitFor(() => {
      expect(adminService.getUserDetails).toHaveBeenCalledTimes(2);
    });
  });

  it("revokes an assigned role after confirmation", async () => {
    await renderLoadedPage();

    fireEvent.click(screen.getByRole("button", { name: "Revoke role" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();

    expect(
      screen.getByText(
        "Are you sure you want to revoke the USER role from this user?",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(adminService.revokeRole).toHaveBeenCalledWith(
        TARGET_USER_ID,
        USER_ROLE_ID,
      );
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Role revoked successfully.",
    );

    await waitFor(() => {
      expect(adminService.getUserDetails).toHaveBeenCalledTimes(2);
    });
  });

  it("does not show role controls without roles:assign:any", async () => {
    const user = {
      ...superAdmin,
      permissions: ["roles:read:any"],
    };

    await renderLoadedPage(user);

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: "Revoke role" }),
    ).not.toBeInTheDocument();

    expect(adminService.listRoles).not.toHaveBeenCalled();
  });

  it("does not show role controls without roles:read:any", async () => {
    const user = {
      ...superAdmin,
      permissions: ["roles:assign:any"],
    };

    await renderLoadedPage(user);

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: "Revoke role" }),
    ).not.toBeInTheDocument();

    expect(adminService.listRoles).not.toHaveBeenCalled();
  });

  it("does not allow an administrator to manage their own roles", async () => {
    const selfDetails = {
      data: {
        ...targetUserDetails,
        user: {
          ...targetUserDetails.user,
          id: ADMIN_USER_ID,
        },
      },
    };

    adminService.getUserDetails.mockResolvedValue(selfDetails);

    renderPage();

    expect(
      await screen.findByText(
        "You cannot manage your own account from the admin panel.",
      ),
    ).toBeInTheDocument();

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: "Revoke role" }),
    ).not.toBeInTheDocument();

    expect(adminService.listRoles).not.toHaveBeenCalled();
  });

  it("displays backend errors when role assignment fails", async () => {
    adminService.assignRole.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          message: "Privileged roles require an active user.",
        },
      },
    });

    await renderLoadedPage();

    fireEvent.change(await screen.findByRole("combobox"), {
      target: { value: ADMIN_ROLE_ID },
    });

    fireEvent.click(screen.getByRole("button", { name: "Assign role" }));

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Privileged roles require an active user.",
    );
  });

  it("allows cancelling a pending role action", async () => {
    await renderLoadedPage();

    fireEvent.click(screen.getByRole("button", { name: "Revoke role" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    expect(adminService.revokeRole).not.toHaveBeenCalled();
  });
});
