import {
  Activity,
  ArrowLeft,
  ClipboardList,
  Clock,
  Monitor,
  RefreshCw,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { hasPermission, hasRole } from "../../../lib/authorization";
import { adminService } from "../../../services/admin.service";
import { useAuth } from "../../auth/context/auth-context.js";

const STATUS_STYLES = {
  ACTIVE: "bg-green-100 text-green-700",
  PENDING_VERIFICATION: "bg-yellow-100 text-yellow-700",
  SUSPENDED: "bg-red-100 text-red-700",
  DISABLED: "bg-gray-100 text-gray-700",
};

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
        STATUS_STYLES[status] || "bg-gray-100 text-gray-700"
      }`}
    >
      {status?.replaceAll("_", " ") || "UNKNOWN"}
    </span>
  );
}

function formatDate(value) {
  if (!value) return "Never";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function InfoItem({ label, value }) {
  return (
    <div>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 break-words text-sm font-medium text-gray-900">
        {value || "—"}
      </p>
    </div>
  );
}

function Section({ title, icon: Icon, children }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-5 flex items-center gap-2">
        <Icon size={19} className="text-gray-500" />
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function EmptyState({ children }) {
  return <p className="py-6 text-center text-sm text-gray-500">{children}</p>;
}

export default function AdminUserDetailsPage() {
  const { userId } = useParams();

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const { user: currentUser } = useAuth();

  const [availableRoles, setAvailableRoles] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [pendingAction, setPendingAction] = useState(null);

  const canManageStatus = hasPermission(currentUser, "users:suspend:any");

  const canManageRoles =
    hasPermission(currentUser, "roles:assign:any") &&
    hasPermission(currentUser, "roles:read:any");

  const isSuperAdmin = hasRole(currentUser, "SUPER_ADMIN");

  const isSelf = Boolean(
    currentUser?.id && details?.user?.id === currentUser.id,
  );

  useEffect(() => {
    if (!canManageRoles || !details || isSelf) return;

    let cancelled = false;

    async function loadRoles() {
      try {
        const response = await adminService.listRoles();

        if (!cancelled) {
          const roles = response.data || [];

          // An ordinary ADMIN must not be offered privileged roles.
          setAvailableRoles(
            isSuperAdmin ? roles : roles.filter((role) => role.name === "USER"),
          );
        }
      } catch {
        if (!cancelled) {
          setActionError("Unable to load available roles.");
        }
      }
    }

    loadRoles();

    return () => {
      cancelled = true;
    };
  }, [canManageRoles, isSelf, isSuperAdmin, details]);

  //   const loadUser = useCallback(async () => {
  //     setLoading(true);
  //     setError("");

  //     try {
  //       const response = await adminService.getUserDetails(userId);
  //       setDetails(response.data);
  //     } catch (err) {
  //       setDetails(null);

  //       if (err.response?.status === 404) {
  //         setError("User not found.");
  //       } else if (err.response?.status === 403) {
  //         setError("You do not have permission to view this user.");
  //       } else {
  //         setError(
  //           err.response?.data?.message ||
  //             "Failed to load user details. Please try again.",
  //         );
  //       }
  //     } finally {
  //       setLoading(false);
  //     }
  //   }, [userId]);

  //   useEffect(() => {
  //     loadUser();
  //   }, [loadUser]);

  useEffect(() => {
    let cancelled = false;

    async function fetchUser() {
      setLoading(true);
      setError("");

      try {
        const response = await adminService.getUserDetails(userId);

        if (cancelled) return;

        setDetails(response.data);
      } catch (err) {
        if (cancelled) return;

        setDetails(null);

        if (err.response?.status === 404) {
          setError("User not found.");
        } else if (err.response?.status === 403) {
          setError("You do not have permission to view this user.");
        } else {
          setError(
            err.response?.data?.message ||
              "Failed to load user details. Please try again.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchUser();

    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

  function loadUser() {
    setRefreshKey((current) => current + 1);
  }

  const showActionMessage = (message) => {
    setActionError("");
    setActionSuccess(message);
  };

  const executeAction = async () => {
    if (!pendingAction || actionLoading || isSelf) return;

    setActionLoading(true);
    setActionError("");
    setActionSuccess("");

    try {
      if (pendingAction.type === "status") {
        await adminService.updateUserStatus(userId, pendingAction.status);

        showActionMessage(
          `User status changed to ${pendingAction.status.replaceAll("_", " ")}.`,
        );
      }

      if (pendingAction.type === "assign-role") {
        await adminService.assignRole(userId, pendingAction.roleId);

        showActionMessage("Role assigned successfully.");
        setSelectedRoleId("");
      }

      if (pendingAction.type === "revoke-role") {
        await adminService.revokeRole(userId, pendingAction.roleId);

        showActionMessage("Role revoked successfully.");
      }

      setPendingAction(null);
      await loadUser();
    } catch (err) {
      setActionError(
        err.response?.data?.message ||
          "The requested action could not be completed.",
      );
    } finally {
      setActionLoading(false);
    }
  };

  const requestStatusChange = (status) => {
    if (!canManageStatus || isSelf || status === user.status) return;

    setPendingAction({
      type: "status",
      status,
      title: "Change user status",
      description: `Are you sure you want to change this user's status to ${status.replaceAll("_", " ")}?`,
    });
  };

  const requestRoleAssignment = () => {
    if (!canManageRoles || isSelf || !selectedRoleId) return;

    const role = availableRoles.find((item) => item.id === selectedRoleId);

    if (!role) return;

    setPendingAction({
      type: "assign-role",
      roleId: role.id,
      title: "Assign role",
      description: `Are you sure you want to assign the ${role.name} role to this user?`,
    });
  };

  const requestRoleRevocation = (role) => {
    if (!canManageRoles || !details || isSelf) return;

    setPendingAction({
      type: "revoke-role",
      roleId: role.id,
      title: "Revoke role",
      description: `Are you sure you want to revoke the ${role.name} role from this user?`,
    });
  };

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <RefreshCw className="animate-spin text-gray-500" size={24} />
        <span className="ml-3 text-sm text-gray-500">
          Loading user details...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft size={16} />
          Back to users
        </Link>

        <div className="rounded-xl border border-red-200 bg-red-50 p-6">
          <p className="font-semibold text-red-700">{error}</p>
          <button
            onClick={loadUser}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-100"
          >
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const {
    user,
    activeSessions = [],
    recentLoginAttempts = [],
    recentAuditLogs = [],
  } = details;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/admin/users"
            className="mb-3 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
          >
            <ArrowLeft size={16} />
            Back to users
          </Link>

          <h1 className="text-2xl font-bold text-gray-900">User details</h1>
          <p className="mt-1 text-sm text-gray-500">
            Account information, access and activity.
          </p>
        </div>

        <button
          onClick={loadUser}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50"
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {/* Account overview */}
      <Section title="Account overview" icon={UserRound}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">
              {[user.firstName, user.lastName].filter(Boolean).join(" ") ||
                "Unnamed user"}
            </h2>
            <p className="mt-1 text-sm text-gray-500">{user.email}</p>
          </div>
          <StatusBadge status={user.status} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem
            label="Email verification"
            value={user.emailVerifiedAt ? "Verified" : "Not verified"}
          />
          <InfoItem label="User ID" value={user.id} />
          <InfoItem label="Last login" value={formatDate(user.lastLoginAt)} />
          <InfoItem label="Registered" value={formatDate(user.createdAt)} />
          <InfoItem label="Last updated" value={formatDate(user.updatedAt)} />
          <InfoItem
            label="Password changed"
            value={formatDate(user.passwordChangedAt)}
          />
        </div>
      </Section>

      <Section title="Account management" icon={ShieldCheck}>
        {isSelf && (
          <p className="mb-4 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800">
            You cannot manage your own account from the admin panel.
          </p>
        )}

        {actionError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {actionError}
          </div>
        )}

        {actionSuccess && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
          >
            {actionSuccess}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          {/* Status management */}
          <div className="rounded-lg border border-gray-200 p-4">
            <h3 className="font-semibold text-gray-900">Account status</h3>

            <p className="mt-1 text-sm text-gray-500">
              Current status: {user.status.replaceAll("_", " ")}
            </p>

            {canManageStatus && !isSelf ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {["ACTIVE", "SUSPENDED", "DISABLED"].map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={actionLoading || user.status === status}
                    onClick={() => requestStatusChange(status)}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {status.replaceAll("_", " ")}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-gray-500">
                {isSelf
                  ? "Self-management is unavailable."
                  : "You do not have permission to change user status."}
              </p>
            )}
          </div>

          {/* Role assignment */}
          <div className="rounded-lg border border-gray-200 p-4">
            <h3 className="font-semibold text-gray-900">Assign a role</h3>

            {canManageRoles && !isSelf ? (
              <>
                <select
                  value={selectedRoleId}
                  onChange={(event) => setSelectedRoleId(event.target.value)}
                  disabled={actionLoading}
                  className="mt-4 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-gray-500"
                >
                  <option value="">Select a role</option>

                  {availableRoles
                    .filter(
                      (role) =>
                        !user.roles?.some(
                          (assigned) => assigned.id === role.id,
                        ),
                    )
                    .map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                </select>

                <button
                  type="button"
                  onClick={requestRoleAssignment}
                  disabled={!selectedRoleId || actionLoading}
                  className="mt-3 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Assign role
                </button>
              </>
            ) : (
              <p className="mt-3 text-xs text-gray-500">
                {isSelf
                  ? "Self-management is unavailable."
                  : "You do not have permission to manage roles."}
              </p>
            )}
          </div>
        </div>
      </Section>

      {/* Roles */}
      <Section title="Assigned roles" icon={ShieldCheck}>
        {user.roles?.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {user.roles.map((role) => (
              <div
                key={role.id}
                className="rounded-lg border border-gray-200 p-4"
              >
                <h3 className="font-semibold text-gray-900">{role.name}</h3>
                <p className="mt-1 text-sm text-gray-500">
                  {role.description || "No description"}
                </p>
                <p className="mt-3 text-xs text-gray-500">
                  Assigned: {formatDate(role.assignedAt)}
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  {role.permissions?.map((permission) => (
                    <span
                      key={permission.key}
                      title={permission.description || ""}
                      className="rounded-md bg-gray-100 px-2 py-1 text-xs text-gray-700"
                    >
                      {permission.key}
                    </span>
                  ))}
                </div>
                {canManageRoles &&
                  !isSelf &&
                  (isSuperAdmin || role.name === "USER") && (
                    <button
                      type="button"
                      onClick={() => requestRoleRevocation(role)}
                      disabled={actionLoading}
                      className="mt-4 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      Revoke role
                    </button>
                  )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState>No roles assigned.</EmptyState>
        )}
      </Section>

      {/* Active sessions */}
      <Section title="Active sessions" icon={Monitor}>
        {activeSessions.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-left text-sm">
              <thead className="border-b bg-gray-50 text-gray-500">
                <tr>
                  <th className="p-3">Device</th>
                  <th className="p-3">IP address</th>
                  <th className="p-3">Last activity</th>
                  <th className="p-3">Created</th>
                  <th className="p-3">Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activeSessions.map((session) => (
                  <tr key={session.id}>
                    <td className="p-3">
                      <p className="font-medium">
                        {session.deviceName || "Unknown device"}
                      </p>
                      <p className="mt-1 max-w-xs truncate text-xs text-gray-500">
                        {session.userAgent || "Unknown user agent"}
                      </p>
                    </td>
                    <td className="p-3">{session.ipAddress || "—"}</td>
                    <td className="p-3">{formatDate(session.lastSeenAt)}</td>
                    <td className="p-3">{formatDate(session.createdAt)}</td>
                    <td className="p-3">{formatDate(session.expiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState>No active sessions.</EmptyState>
        )}
      </Section>

      {/* Login attempts */}
      <Section title="Recent login attempts" icon={Activity}>
        {recentLoginAttempts.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="border-b bg-gray-50 text-gray-500">
                <tr>
                  <th className="p-3">Result</th>
                  <th className="p-3">Failure reason</th>
                  <th className="p-3">IP address</th>
                  <th className="p-3">User agent</th>
                  <th className="p-3">Attempted at</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recentLoginAttempts.map((attempt) => (
                  <tr key={attempt.id}>
                    <td className="p-3">
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          attempt.success
                            ? "bg-green-100 text-green-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {attempt.success ? "Success" : "Failed"}
                      </span>
                    </td>
                    <td className="p-3">{attempt.failureReason || "—"}</td>
                    <td className="p-3">{attempt.ipAddress || "—"}</td>
                    <td className="max-w-xs truncate p-3">
                      {attempt.userAgent || "—"}
                    </td>
                    <td className="p-3">{formatDate(attempt.attemptedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState>No login attempts recorded.</EmptyState>
        )}
      </Section>

      {/* Audit activity */}
      <Section title="Recent audit activity" icon={ClipboardList}>
        {recentAuditLogs.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-150 text-left text-sm">
              <thead className="border-b bg-gray-50 text-gray-500">
                <tr>
                  <th className="p-3">Action</th>
                  <th className="p-3">Resource</th>
                  <th className="p-3">Resource ID</th>
                  <th className="p-3">IP address</th>
                  <th className="p-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recentAuditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="p-3 font-medium">{log.action}</td>
                    <td className="p-3">{log.resource || "—"}</td>
                    <td className="max-w-xs truncate p-3">
                      {log.resourceId || "—"}
                    </td>
                    <td className="p-3">{log.ipAddress || "—"}</td>
                    <td className="p-3">{formatDate(log.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState>No audit activity recorded.</EmptyState>
        )}
      </Section>

      <div className="flex items-center gap-2 text-xs text-gray-400">
        <Clock size={14} />
        Activity data is limited to the most recent records returned by the API.
      </div>

      {pendingAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-action-title"
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
          >
            <h2
              id="admin-action-title"
              className="text-lg font-semibold text-gray-900"
            >
              {pendingAction.title}
            </h2>

            <p className="mt-3 text-sm leading-6 text-gray-600">
              {pendingAction.description}
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setPendingAction(null)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={actionLoading}
                onClick={executeAction}
                className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
              >
                {actionLoading ? "Processing..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
