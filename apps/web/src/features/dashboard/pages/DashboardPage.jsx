import { CheckCircle2, ShieldCheck, UserRound, XCircle } from "lucide-react";

import { useAuth } from "../../auth/context/auth-context.js";

function InfoItem({ label, value }) {
  return (
    <div>
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 wrap-break-word text-sm font-medium text-slate-900">
        {value || "Not available"}
      </dd>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");

  const isEmailVerified = Boolean(user?.emailVerifiedAt);

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm font-medium text-indigo-600">Overview</p>

        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Welcome{fullName ? `, ${fullName}` : ""}
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Manage your account and review your authentication status.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-indigo-50 p-2.5">
              <UserRound className="h-5 w-5 text-indigo-600" />
            </div>

            <div>
              <p className="text-sm text-slate-500">Account status</p>
              <p className="mt-1 font-semibold text-slate-900">
                {user?.status || "Not available"}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-emerald-50 p-2.5">
              {isEmailVerified ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <XCircle className="h-5 w-5 text-amber-600" />
              )}
            </div>

            <div>
              <p className="text-sm text-slate-500">Email verification</p>
              <p className="mt-1 font-semibold text-slate-900">
                {isEmailVerified ? "Verified" : "Not verified"}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-1">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-violet-50 p-2.5">
              <ShieldCheck className="h-5 w-5 text-violet-600" />
            </div>

            <div>
              <p className="text-sm text-slate-500">Assigned roles</p>
              <p className="mt-1 font-semibold text-slate-900">
                {user?.roles?.length ?? 0}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Account information
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Information associated with your authenticated account.
          </p>
        </div>

        <dl className="mt-6 grid gap-6 border-t border-slate-100 pt-6 sm:grid-cols-2">
          <InfoItem label="Name" value={fullName} />
          <InfoItem label="Email" value={user?.email} />
          <InfoItem label="Account status" value={user?.status} />
          <InfoItem
            label="Email verified"
            value={isEmailVerified ? "Yes" : "No"}
          />
        </dl>

        <div className="mt-8 border-t border-slate-100 pt-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Assigned roles
          </h3>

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
      </section>
    </div>
  );
}
