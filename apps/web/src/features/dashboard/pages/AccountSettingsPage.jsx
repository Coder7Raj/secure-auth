import { AlertTriangle, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { getApiError } from "../../../lib/axios.js";
import { useAuth } from "../../auth/context/auth-context.js";
import ActiveSessions from "../components/ActiveSessions.jsx";
import ChangePasswordForm from "../components/ChangePasswordForm.jsx";

function InfoItem({ label, value }) {
  return (
    <div>
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 wrap-break-word text-sm font-semibold text-slate-900">
        {value || "Not available"}
      </dd>
    </div>
  );
}

export default function AccountSettingsPage() {
  const { user, deactivateAccount } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [error, setError] = useState("");

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");

  async function handleDeactivate(event) {
    event.preventDefault();
    setError("");

    if (!confirmation) {
      setError("Please confirm that you understand the consequences.");
      return;
    }

    if (!currentPassword) {
      setError("Enter your current password to continue.");
      return;
    }

    setIsDeactivating(true);

    try {
      await deactivateAccount(currentPassword);
      navigate("/login", {
        replace: true,
        state: { message: "Your account has been deactivated." },
      });
    } catch (deactivationError) {
      setError(getApiError(deactivationError).message);
    } finally {
      setIsDeactivating(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <section>
        <p className="text-sm font-medium text-indigo-600">Account</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Account settings
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Review your account information and manage your account security.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-indigo-50 p-2.5">
            <UserRound className="h-5 w-5 text-indigo-600" />
          </div>
          <div>
            <h2 className="font-semibold text-slate-900">
              Account information
            </h2>
            <p className="text-sm text-slate-500">
              Your currently authenticated account details.
            </p>
          </div>
        </div>

        <dl className="mt-6 grid gap-6 border-t border-slate-100 pt-6 sm:grid-cols-2">
          <InfoItem label="Name" value={fullName} />
          <InfoItem label="Email" value={user?.email} />
          <InfoItem label="Account status" value={user?.status} />
          <InfoItem
            label="Email verification"
            value={user?.emailVerifiedAt ? "Verified" : "Not verified"}
          />
        </dl>
      </section>

      <ChangePasswordForm />

      <ActiveSessions />

      <section className="rounded-xl border border-red-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-red-50 p-2.5">
            <AlertTriangle className="h-5 w-5 text-red-600" />
          </div>

          <div>
            <h2 className="font-semibold text-red-700">Deactivate account</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Deactivating your account disables access and revokes your active
              sessions. You will be signed out after the operation succeeds.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <p className="text-sm leading-6 text-amber-900">
              You cannot reactivate your own account. Only an administrator can
              reactivate a deactivated account.
            </p>
          </div>
        </div>

        <form onSubmit={handleDeactivate} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="deactivation-password"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Current password
            </label>
            <input
              id="deactivation-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              disabled={isDeactivating}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100 disabled:bg-slate-100"
              placeholder="Enter your current password"
            />
          </div>

          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={confirmation}
              onChange={(event) => setConfirmation(event.target.checked)}
              disabled={isDeactivating}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
            />
            <span>
              I understand that my account will be disabled, my active sessions
              will be revoked, and I cannot reactivate it myself.
            </span>
          </label>

          {error && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          )}

          <div className="border-t border-slate-100 pt-5">
            <button
              type="submit"
              disabled={isDeactivating || !confirmation || !currentPassword}
              className="rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isDeactivating ? "Deactivating..." : "Deactivate my account"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
