import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";

import { hasPermission } from "../../../lib/authorization.js";
import { getApiError } from "../../../lib/axios.js";
import { useAuth } from "../../auth/context/auth-context.js";

const workspaceItems = [
  {
    label: "Dashboard",
    to: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Settings",
    to: "/settings",
    icon: Settings,
  },
];

const administrationItems = [
  {
    label: "Admin dashboard",
    to: "/admin/dashboard",
    icon: ShieldCheck,
    permission: "users:read:any",
  },
  {
    label: "Users",
    to: "/admin/users",
    icon: Users,
    permission: "users:read:any",
  },
  {
    label: "Audit Logs",
    to: "/admin/audit-logs",
    icon: ClipboardList,
    permission: "audit-logs:read:any",
  },
  {
    label: "Roles & Permissions",
    to: "/admin/roles-permissions",
    icon: Shield,
    permission: "roles:read:any",
  },
];

function getUserInitials(user) {
  const firstName = user?.firstName?.trim() || "";
  const lastName = user?.lastName?.trim() || "";

  const initials = `${firstName.charAt(0)}${lastName.charAt(0)}`;

  return initials || user?.email?.charAt(0)?.toUpperCase() || "U";
}

function NavigationSection({ title, items, closeSidebar }) {
  return (
    <div className="mb-7">
      <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
        {title}
      </p>

      <nav aria-label={`${title} navigation`} className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={closeSidebar}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`
              }
            >
              <Icon className="h-5 w-5" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");

  const visibleAdministrationItems = administrationItems.filter((item) =>
    hasPermission(user, item.permission),
  );

  async function handleLogout() {
    setIsLoggingOut(true);
    setLogoutError("");

    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(getApiError(error).message);
    } finally {
      setIsLoggingOut(false);
    }
  }

  function closeSidebar() {
    setIsSidebarOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {isSidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={closeSidebar}
        />
      )}

      <aside
        id="app-sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-indigo-600" />
            <span className="text-lg font-bold text-slate-900">SecureAuth</span>
          </div>

          <button
            type="button"
            onClick={closeSidebar}
            aria-label="Close navigation menu"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          <NavigationSection
            title="Workspace"
            items={workspaceItems}
            closeSidebar={closeSidebar}
          />

          {visibleAdministrationItems.length > 0 && (
            <NavigationSection
              title="Administration"
              items={visibleAdministrationItems}
              closeSidebar={closeSidebar}
            />
          )}
        </div>

        <div className="border-t border-slate-200 p-4">
          <div className="flex items-center gap-3 rounded-lg px-2 py-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
              {getUserInitials(user)}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">
                {fullName || "Account"}
              </p>
              <p className="truncate text-xs text-slate-500">
                {user?.email || ""}
              </p>
            </div>
          </div>

          {logoutError && (
            <p role="alert" className="mb-3 text-xs text-red-600">
              {logoutError}
            </p>
          )}

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut className="h-5 w-5" />
            {isLoggingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </aside>

      <div className="min-h-screen lg:pl-72">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={isSidebarOpen}
              aria-controls="app-sidebar"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <p className="text-sm font-medium text-slate-500">
              SecureAuth Workspace
            </p>
          </div>

          <div className="hidden text-sm text-slate-500 sm:block">
            Signed in as{" "}
            <span className="font-medium text-slate-700">
              {user?.email || "User"}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
