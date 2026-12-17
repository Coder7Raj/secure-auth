import { Activity, ClipboardList, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";

import { adminService } from "../../../services/admin.service.js";

function MetricCard({ title, value, description, icon: Icon }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{title}</p>
        <div className="rounded-lg bg-indigo-50 p-2.5">
          <Icon className="h-5 w-5 text-indigo-600" />
        </div>
      </div>

      <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
        {value ?? 0}
      </p>

      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </article>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function EmptyState({ message }) {
  return <p className="text-sm text-slate-500">{message}</p>;
}

function LoginTrend({ data = [] }) {
  const recentDays = data.slice(-14);

  const maxAttempts = Math.max(
    1,
    ...recentDays.map((item) => item.successful + item.failed),
  );

  if (recentDays.length === 0) {
    return <EmptyState message="No login trend data available." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
          Successful
        </span>

        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
          Failed
        </span>
      </div>

      {recentDays.map((item) => {
        const total = item.successful + item.failed;
        const successfulWidth = (item.successful / maxAttempts) * 100;
        const failedWidth = (item.failed / maxAttempts) * 100;

        return (
          <div
            key={item.date}
            className="grid grid-cols-[100px_1fr_48px] items-center gap-3"
          >
            <span className="text-xs text-slate-500">{item.date}</span>

            <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${successfulWidth}%` }}
                title={`${item.successful} successful`}
              />

              <div
                className="h-full bg-red-500"
                style={{ width: `${failedWidth}%` }}
                title={`${item.failed} failed`}
              />
            </div>

            <span className="text-right text-xs font-semibold text-slate-700">
              {total}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminDashboardPage() {
  const [days, setDays] = useState(30);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // useEffect(() => {
  //   let active = true;

  //   async function loadDashboard() {
  //     setLoading(true);
  //     setError("");

  //     try {
  //       const response = await adminService.getDashboard({ days });

  //       if (active) {
  //         setDashboard(response.data);
  //       }
  //     } catch (err) {
  //       if (active) {
  //         setError(
  //           err.response?.data?.message ||
  //             "Unable to load the admin dashboard.",
  //         );
  //       }
  //     } finally {
  //       if (active) {
  //         setLoading(false);
  //       }
  //     }
  //   }

  //   loadDashboard();

  //   return () => {
  //     active = false;
  //   };
  // }, [days, refreshKey]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      setLoading(true);
      setError("");

      try {
        const response = await adminService.getDashboard(
          { days },
          { signal: controller.signal },
        );

        setDashboard(response.data);
      } catch (err) {
        if (controller.signal.aborted) return;

        setError(
          err.response?.data?.message || "Unable to load the admin dashboard.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => controller.abort();
  }, [days, refreshKey]);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        Loading admin dashboard...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
      >
        {error}
        <button
          type="button"
          onClick={() => setRefreshKey((current) => current + 1)}
          className="ml-3 font-semibold underline"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!dashboard) {
    return <EmptyState message="No dashboard data available." />;
  }

  const { period, users, sessions, loginActivity, audit, trends } = dashboard;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-indigo-600">Administration</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Admin dashboard
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            System activity, account statistics, and security overview.
          </p>
        </div>

        <label className="flex items-center gap-3 text-sm font-medium text-slate-600">
          Reporting period
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={180}>Last 180 days</option>
            <option value={365}>Last 365 days</option>
          </select>
        </label>
      </header>

      <p className="text-xs text-slate-400">
        Reporting period: {period?.days ?? days} days
      </p>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Total users"
          value={users?.total}
          description={`${users?.newUsers ?? 0} new users in this period`}
          icon={Users}
        />

        <MetricCard
          title="Active sessions"
          value={sessions?.active}
          description={`${sessions?.total ?? 0} total sessions`}
          icon={Activity}
        />

        <MetricCard
          title="Login attempts"
          value={loginActivity?.total}
          description={`${loginActivity?.successRate ?? 0}% success rate`}
          icon={ShieldCheck}
        />

        <MetricCard
          title="Audit events"
          value={audit?.totalEvents}
          description="Recorded system events"
          icon={ClipboardList}
        />
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <Section title="Users by account status">
          {users?.byStatus && Object.keys(users.byStatus).length > 0 ? (
            <div className="space-y-3">
              {Object.entries(users.byStatus).map(([status, count]) => (
                <div
                  key={status}
                  className="flex items-center justify-between border-b border-slate-100 pb-3 last:border-0"
                >
                  <span className="text-sm text-slate-600">
                    {status.replaceAll("_", " ")}
                  </span>
                  <span className="font-semibold text-slate-900">{count}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="No account status data available." />
          )}
        </Section>

        <Section title="Session overview">
          <div className="space-y-3">
            {[
              ["Total sessions", sessions?.total],
              ["Active sessions", sessions?.active],
              ["Revoked sessions", sessions?.revoked],
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between border-b border-slate-100 pb-3 last:border-0"
              >
                <span className="text-sm text-slate-600">{label}</span>
                <span className="font-semibold text-slate-900">
                  {value ?? 0}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Login activity">
          <div className="space-y-3">
            {[
              ["Total attempts", loginActivity?.total],
              ["Successful", loginActivity?.successful],
              ["Failed", loginActivity?.failed],
              ["Success rate", `${loginActivity?.successRate ?? 0}%`],
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between border-b border-slate-100 pb-3 last:border-0"
              >
                <span className="text-sm text-slate-600">{label}</span>
                <span className="font-semibold text-slate-900">
                  {value ?? 0}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Security events">
          {audit?.securityEvents?.length ? (
            <div className="space-y-3">
              {audit.securityEvents.map((event) => (
                <div
                  key={event.action}
                  className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3 last:border-0"
                >
                  <span className="break-all text-sm text-slate-600">
                    {event.action}
                  </span>
                  <span className="font-semibold text-slate-900">
                    {event.count}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="No security events recorded in this period." />
          )}
        </Section>
      </section>

      <Section title="Registration trend">
        {trends?.registrations?.length ? (
          <div className="space-y-3">
            {trends.registrations.slice(-14).map((item) => (
              <div
                key={item.date}
                className="grid grid-cols-[100px_1fr_40px] items-center gap-3"
              >
                <span className="text-xs text-slate-500">{item.date}</span>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{
                      width: `${Math.min(
                        100,
                        (item.count /
                          Math.max(
                            1,
                            ...trends.registrations.map((entry) => entry.count),
                          )) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
                <span className="text-right text-xs font-semibold text-slate-700">
                  {item.count}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState message="No registration trend data available." />
        )}
      </Section>

      <Section title="Daily login trend">
        <LoginTrend data={trends?.logins ?? []} />
      </Section>

      <p className="text-xs text-slate-400">
        Generated at:{" "}
        {dashboard.generatedAt
          ? new Date(dashboard.generatedAt).toLocaleString()
          : "Not available"}
      </p>
    </div>
  );
}
