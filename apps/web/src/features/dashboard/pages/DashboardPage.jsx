import { LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { getApiError } from "../../../lib/axios.js";
import { useAuth } from "../../auth/context/auth-context.js";

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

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

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-indigo-600" />
            <span className="text-lg font-bold text-slate-900">SecureAuth</span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            {isLoggingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-100">
              <UserRound className="h-7 w-7 text-indigo-600" />
            </div>

            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Welcome{fullName ? `, ${fullName}` : ""}
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                You are signed in to SecureAuth.
              </p>
            </div>
          </div>

          {logoutError && (
            <p
              role="alert"
              className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {logoutError}
            </p>
          )}

          <div className="mt-8 border-t border-slate-200 pt-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Account information
            </h2>

            <dl className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium text-slate-500">Name</dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {fullName || "Not provided"}
                </dd>
              </div>

              <div>
                <dt className="text-sm font-medium text-slate-500">Email</dt>
                <dd className="mt-1 break-all text-sm text-slate-900">
                  {user?.email || "Not available"}
                </dd>
              </div>

              <div>
                <dt className="text-sm font-medium text-slate-500">
                  Account status
                </dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {user?.status || "Not available"}
                </dd>
              </div>

              <div>
                <dt className="text-sm font-medium text-slate-500">
                  Email verified
                </dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {user?.emailVerifiedAt ? "Yes" : "No"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-8 border-t border-slate-200 pt-6">
            <h2 className="text-lg font-semibold text-slate-900">Roles</h2>

            <div className="mt-3 flex flex-wrap gap-2">
              {user?.roles?.length ? (
                user.roles.map((role) => (
                  <span
                    key={role}
                    className="rounded-full bg-indigo-50 px-3 py-1 text-sm font-medium text-indigo-700"
                  >
                    {role}
                  </span>
                ))
              ) : (
                <p className="text-sm text-slate-500">No roles assigned.</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
