import { Monitor, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { getApiError } from "../../../lib/axios.js";
import { authService } from "../../../services/auth.service.js";
import { useAuth } from "../../auth/context/auth-context.js";

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not available";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getDeviceIcon(userAgent = "") {
  return /mobile|android|iphone|ipad/i.test(userAgent) ? Smartphone : Monitor;
}

function getDeviceName(session) {
  if (session.deviceName) return session.deviceName;
  if (!session.userAgent) return "Unknown device";

  const agent = session.userAgent;

  let browser = "Unknown browser";
  if (/Edg\//i.test(agent)) browser = "Microsoft Edge";
  else if (/Firefox\//i.test(agent)) browser = "Firefox";
  else if (/Chrome\//i.test(agent)) browser = "Chrome";
  else if (/Safari\//i.test(agent)) browser = "Safari";

  let operatingSystem = "Unknown operating system";
  if (/Windows/i.test(agent)) operatingSystem = "Windows";
  else if (/Android/i.test(agent)) operatingSystem = "Android";
  else if (/iPhone|iPad|iPod/i.test(agent)) operatingSystem = "iOS";
  else if (/Mac OS/i.test(agent)) operatingSystem = "macOS";
  else if (/Linux/i.test(agent)) operatingSystem = "Linux";

  return `${browser} on ${operatingSystem}`;
}

export default function ActiveSessions() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [sessions, setSessions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRevokingOthers, setIsRevokingOthers] = useState(false);
  const [revokingId, setRevokingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadSessions = useCallback(async () => {
    try {
      setError("");

      const response = await authService.getSessions();
      setSessions(response.data?.sessions ?? []);
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function fetchSessions() {
      try {
        const response = await authService.getSessions();

        if (isMounted) {
          setSessions(response.data?.sessions ?? []);
        }
      } catch (requestError) {
        if (isMounted) {
          setError(getApiError(requestError).message);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    fetchSessions();

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleRevokeSession(session) {
    const device = getDeviceName(session);

    if (
      !window.confirm(
        `Revoke this session (${device})? This device will be signed out if it is the current session.`,
      )
    ) {
      return;
    }

    setError("");
    setMessage("");
    setRevokingId(session.id);

    try {
      await authService.revokeSession(session.id);

      if (session.isCurrent) {
        // The API has revoked the current session and cleared its cookies.
        await logout();
        navigate("/login", { replace: true });
        return;
      }

      setSessions((current) =>
        current.filter((item) => item.id !== session.id),
      );
      setMessage("Session revoked successfully.");
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setRevokingId(null);
    }
  }

  async function handleRevokeOthers() {
    const otherSessions = sessions.filter((session) => !session.isCurrent);

    if (otherSessions.length === 0) return;

    if (
      !window.confirm(
        `Revoke all ${otherSessions.length} other active session(s)? Your current session will remain active.`,
      )
    ) {
      return;
    }

    setError("");
    setMessage("");
    setIsRevokingOthers(true);

    try {
      const response = await authService.revokeOtherSessions();

      setSessions((current) => current.filter((session) => session.isCurrent));

      const count = response.data?.revokedCount ?? otherSessions.length;
      setMessage(`${count} other session(s) revoked successfully.`);
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setIsRevokingOthers(false);
    }
  }

  const otherSessionCount = sessions.filter(
    (session) => !session.isCurrent,
  ).length;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-violet-50 p-2.5">
            <ShieldCheck className="h-5 w-5 text-violet-600" />
          </div>
          <div>
            <h2 className="font-semibold text-slate-900">Active sessions</h2>
            <p className="text-sm text-slate-500">
              Review devices currently signed in to your account.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={loadSessions}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleRevokeOthers}
            disabled={isLoading || isRevokingOthers || otherSessionCount === 0}
            className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRevokingOthers ? "Revoking..." : "Revoke other sessions"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-5 text-sm font-medium text-red-600">
          {error}
        </p>
      )}

      {message && (
        <p role="status" className="mt-5 text-sm font-medium text-emerald-700">
          {message}
        </p>
      )}

      {isLoading ? (
        <p className="mt-6 text-sm text-slate-500">
          Loading active sessions...
        </p>
      ) : sessions.length === 0 ? (
        <p className="mt-6 text-sm text-slate-500">
          No active sessions were returned.
        </p>
      ) : (
        <div className="mt-6 divide-y divide-slate-100 border-t border-slate-100">
          {sessions.map((session) => {
            const DeviceIcon = getDeviceIcon(session.userAgent);

            return (
              <article
                key={session.id}
                className="flex flex-col gap-4 py-5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 gap-3">
                  <div className="rounded-lg bg-slate-100 p-2.5">
                    <DeviceIcon className="h-5 w-5 text-slate-600" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="wrap-break-word text-sm font-semibold text-slate-900">
                        {getDeviceName(session)}
                      </h3>

                      {session.isCurrent && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                          This device
                        </span>
                      )}
                    </div>

                    <dl className="mt-2 grid gap-x-6 gap-y-1 text-xs text-slate-500 sm:grid-cols-2">
                      <div>
                        <dt className="inline font-medium">IP address: </dt>
                        <dd className="inline">
                          {session.ipAddress || "Not available"}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium">Created: </dt>
                        <dd className="inline">
                          {formatDate(session.createdAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium">Last activity: </dt>
                        <dd className="inline">
                          {formatDate(session.lastSeenAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium">Expires: </dt>
                        <dd className="inline">
                          {formatDate(session.expiresAt)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRevokeSession(session)}
                  disabled={revokingId === session.id}
                  className="self-start rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  {revokingId === session.id ? "Revoking..." : "Revoke"}
                </button>
              </article>
            );
          })}
        </div>
      )}

      {!isLoading && (
        <p className="mt-4 text-xs text-slate-400">
          Only active, non-expired sessions are displayed.
        </p>
      )}
    </section>
  );
}
