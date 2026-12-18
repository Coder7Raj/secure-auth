/* global describe, it, expect */

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";

import { AuthContext } from "../context/auth-context.js";
import PermissionGate from "./PermissionGate.jsx";

function renderGate(authValue, props) {
  return render(
    <AuthContext.Provider value={authValue}>
      <PermissionGate {...props}>
        <button type="button">Sensitive action</button>
      </PermissionGate>
    </AuthContext.Provider>,
  );
}

describe("PermissionGate", () => {
  it("renders children when the user has the required permission", () => {
    renderGate(
      {
        user: { permissions: ["users:suspend:any"] },
      },
      { permission: "users:suspend:any" },
    );

    expect(
      screen.getByRole("button", { name: "Sensitive action" }),
    ).toBeInTheDocument();
  });

  it("hides children when the user lacks the required permission", () => {
    renderGate(
      {
        user: { permissions: ["profile:read:self"] },
      },
      { permission: "users:suspend:any" },
    );

    expect(
      screen.queryByRole("button", { name: "Sensitive action" }),
    ).not.toBeInTheDocument();
  });

  it("renders fallback when permission is missing", () => {
    renderGate(
      {
        user: { permissions: [] },
      },
      {
        permission: "users:suspend:any",
        fallback: <p>Access denied</p>,
      },
    );

    expect(screen.getByText("Access denied")).toBeInTheDocument();
  });

  it("supports requiring all permissions", () => {
    renderGate(
      {
        user: {
          permissions: ["users:read:any", "users:suspend:any"],
        },
      },
      {
        permissions: ["users:read:any", "users:suspend:any"],
        requireAll: true,
      },
    );

    expect(
      screen.getByRole("button", { name: "Sensitive action" }),
    ).toBeInTheDocument();
  });

  it("denies access when one required permission is missing", () => {
    renderGate(
      {
        user: {
          permissions: ["users:read:any"],
        },
      },
      {
        permissions: ["users:read:any", "users:suspend:any"],
        requireAll: true,
      },
    );

    expect(
      screen.queryByRole("button", { name: "Sensitive action" }),
    ).not.toBeInTheDocument();
  });

  it("supports requiring any one permission", () => {
    renderGate(
      {
        user: {
          permissions: ["audit-logs:read:any"],
        },
      },
      {
        permissions: ["users:read:any", "audit-logs:read:any"],
      },
    );

    expect(
      screen.getByRole("button", { name: "Sensitive action" }),
    ).toBeInTheDocument();
  });
});
