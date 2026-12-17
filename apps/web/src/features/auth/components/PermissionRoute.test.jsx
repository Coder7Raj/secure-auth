/* global describe, it, expect */

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { AuthContext } from "../context/auth-context.js";
import PermissionRoute from "./PermissionRoute.jsx";
import ProtectedRoute from "./ProtectedRoute.jsx";

function renderProtectedRoute(authValue, initialPath = "/admin") {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route element={<PermissionRoute permission="users:read:any" />}>
              <Route path="/admin" element={<h1>Admin page</h1>} />
            </Route>

            <Route path="/dashboard" element={<h1>Dashboard page</h1>} />
          </Route>

          <Route path="/login" element={<h1>Login page</h1>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("Admin route authorization", () => {
  it("allows authenticated users with the required permission", () => {
    renderProtectedRoute({
      status: "authenticated",
      error: null,
      user: {
        permissions: ["users:read:any"],
      },
    });

    expect(
      screen.getByRole("heading", { name: "Admin page" }),
    ).toBeInTheDocument();
  });

  it("redirects authenticated users without permission to dashboard", () => {
    renderProtectedRoute({
      status: "authenticated",
      error: null,
      user: {
        permissions: ["profile:read:self"],
      },
    });

    expect(
      screen.getByRole("heading", { name: "Dashboard page" }),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("heading", { name: "Admin page" }),
    ).not.toBeInTheDocument();
  });

  it("redirects unauthenticated users to login", () => {
    renderProtectedRoute({
      status: "unauthenticated",
      error: null,
      user: null,
    });

    expect(
      screen.getByRole("heading", { name: "Login page" }),
    ).toBeInTheDocument();
  });
});
