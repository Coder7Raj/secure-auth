import {
  ArrowLeft,
  Check,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { hasPermission } from "../../../lib/authorization.js";
import { adminService } from "../../../services/admin.service.js";
import { useAuth } from "../../auth/context/auth-context.js";

function groupPermissions(permissions = []) {
  return permissions.reduce((groups, permission) => {
    const resource = permission.key.split(":")[0] || "other";

    if (!groups[resource]) {
      groups[resource] = [];
    }

    groups[resource].push(permission);
    return groups;
  }, {});
}

function formatResource(resource) {
  return resource
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function PermissionGroup({ title, permissions, assignedKeys }) {
  return (
    <section className="rounded-lg border border-gray-200">
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
        <h3 className="text-sm font-semibold text-gray-800">{title}</h3>
      </div>

      <div className="divide-y divide-gray-100">
        {permissions.map((permission) => {
          const assigned = assignedKeys.has(permission.key);

          return (
            <div
              key={permission.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="break-all text-sm font-medium text-gray-800">
                  {permission.key}
                </p>
                {permission.description && (
                  <p className="mt-1 text-xs text-gray-500">
                    {permission.description}
                  </p>
                )}
              </div>

              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  assigned
                    ? "bg-green-100 text-green-700"
                    : "bg-gray-100 text-gray-500"
                }`}
              >
                {assigned ? <Check size={13} /> : <X size={13} />}
                {assigned ? "Assigned" : "Not assigned"}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function AdminRolesPermissionsPage() {
  const { user } = useAuth();

  const canReadPermissions = hasPermission(user, "permissions:read:any");

  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  //   const [selectedRoleId, setSelectedRoleId] = useState("");
  //   const [selectedRole, setSelectedRole] = useState(null);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [roleDetails, setRoleDetails] = useState(null);
  const selectedRole =
    roleDetails?.roleId === selectedRoleId ? roleDetails.data : null;

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  const assignedKeys = useMemo(
    () =>
      new Set(
        (selectedRole?.permissions || []).map((permission) => permission.key),
      ),
    [selectedRole],
  );

  const permissionGroups = useMemo(
    () => groupPermissions(permissions),
    [permissions],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadPage() {
      setLoading(true);
      setError("");

      try {
        const requests = [
          adminService.listRoles(),
          canReadPermissions
            ? adminService.listPermissions()
            : Promise.resolve({ data: [] }),
        ];

        const [rolesResponse, permissionsResponse] =
          await Promise.all(requests);

        if (cancelled) return;

        const roleData = rolesResponse.data || [];

        setRoles(roleData);
        setPermissions(permissionsResponse.data || []);

        setSelectedRoleId((current) => {
          if (roleData.some((role) => role.id === current)) {
            return current;
          }

          return roleData[0]?.id || "";
        });
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message ||
              "Unable to load roles and permissions.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadPage();

    return () => {
      cancelled = true;
    };
  }, [canReadPermissions, retryKey]);

  //   useEffect(() => {
  //     if (!selectedRoleId) {
  //       setSelectedRole(null);
  //       return undefined;
  //     }

  //     let cancelled = false;

  //     async function loadRoleDetails() {
  //       setDetailLoading(true);
  //       setDetailError("");
  //       setSelectedRole(null);

  //       try {
  //         const response = await adminService.getRole(selectedRoleId);

  //         if (!cancelled) {
  //           setSelectedRole(response.data);
  //         }
  //       } catch (err) {
  //         if (!cancelled) {
  //           setDetailError(
  //             err.response?.data?.message || "Unable to load role details.",
  //           );
  //         }
  //       } finally {
  //         if (!cancelled) {
  //           setDetailLoading(false);
  //         }
  //       }
  //     }

  //     loadRoleDetails();

  //     return () => {
  //       cancelled = true;
  //     };
  //   }, [selectedRoleId]);

  useEffect(() => {
    if (!selectedRoleId) {
      return undefined;
    }

    let cancelled = false;

    async function loadRoleDetails() {
      setDetailLoading(true);
      setDetailError("");

      try {
        const response = await adminService.getRole(selectedRoleId);

        if (!cancelled) {
          setRoleDetails({
            roleId: selectedRoleId,
            data: response.data,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setDetailError(
            err.response?.data?.message || "Unable to load role details.",
          );
        }
      } finally {
        if (!cancelled) {
          setDetailLoading(false);
        }
      }
    }

    loadRoleDetails();

    return () => {
      cancelled = true;
    };
  }, [selectedRoleId]);

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <RefreshCw className="animate-spin text-gray-500" size={22} />
        <span className="ml-3 text-sm text-gray-500">
          Loading roles and permissions...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-red-200 bg-red-50 p-5">
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
          <button
            type="button"
            onClick={() => setRetryKey((current) => current + 1)}
            className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/dashboard"
          className="mb-3 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
        >
          <ArrowLeft size={16} />
          Back to admin dashboard
        </Link>

        <h1 className="text-2xl font-bold text-gray-900">
          Roles & Permissions
        </h1>

        <p className="mt-1 text-sm text-gray-500">
          Review system roles, their assigned permissions, and access
          boundaries.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-indigo-50 p-3">
              <ShieldCheck className="text-indigo-600" size={21} />
            </div>
            <div>
              <p className="text-sm text-gray-500">Available roles</p>
              <p className="text-2xl font-bold text-gray-900">{roles.length}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-blue-50 p-3">
              <Users className="text-blue-600" size={21} />
            </div>
            <div>
              <p className="text-sm text-gray-500">Permission definitions</p>
              <p className="text-2xl font-bold text-gray-900">
                {canReadPermissions ? permissions.length : "—"}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* Role list */}
        <section className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="mb-4 text-base font-semibold text-gray-900">
            System roles
          </h2>

          <div className="space-y-2">
            {roles.map((role) => {
              const selected = selectedRoleId === role.id;

              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setSelectedRoleId(role.id)}
                  aria-pressed={selected}
                  className={`w-full rounded-lg border p-3 text-left transition ${
                    selected
                      ? "border-indigo-300 bg-indigo-50"
                      : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-gray-900">
                      {role.name}
                    </span>

                    {role.isSystem && (
                      <span className="rounded-full bg-gray-100 px-2 py-1 text-[10px] font-semibold uppercase text-gray-600">
                        System
                      </span>
                    )}
                  </div>

                  <p className="mt-1 line-clamp-2 text-xs text-gray-500">
                    {role.description || "No description available."}
                  </p>

                  <p className="mt-3 text-xs text-gray-500">
                    {role._count?.users ?? 0} assigned users
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Selected role */}
        <div className="min-w-0 space-y-6">
          {detailLoading && (
            <div className="flex items-center justify-center rounded-xl border border-gray-200 bg-white p-10">
              <RefreshCw className="animate-spin text-gray-500" size={20} />
              <span className="ml-3 text-sm text-gray-500">
                Loading role details...
              </span>
            </div>
          )}

          {detailError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {detailError}
            </div>
          )}

          {!detailLoading && selectedRole && (
            <>
              <section className="rounded-xl border border-gray-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-gray-900">
                      {selectedRole.name}
                    </h2>
                    <p className="mt-2 text-sm text-gray-500">
                      {selectedRole.description || "No description available."}
                    </p>
                  </div>

                  {selectedRole.isSystem && (
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                      System role
                    </span>
                  )}
                </div>

                <div className="mt-5 grid gap-4 border-t border-gray-100 pt-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-gray-500">Assigned users</p>
                    <p className="mt-1 text-lg font-semibold text-gray-900">
                      {selectedRole._count?.users ?? 0}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-500">
                      Assigned permissions
                    </p>
                    <p className="mt-1 text-lg font-semibold text-gray-900">
                      {selectedRole.permissions?.length ?? 0}
                    </p>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">
                    Role permissions
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Permissions currently assigned to this role.
                  </p>
                </div>

                {selectedRole.permissions?.length ? (
                  <div className="grid gap-3">
                    {Object.entries(
                      groupPermissions(selectedRole.permissions),
                    ).map(([resource, items]) => (
                      <PermissionGroup
                        key={resource}
                        title={formatResource(resource)}
                        permissions={items}
                        assignedKeys={assignedKeys}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
                    No permissions assigned to this role.
                  </div>
                )}
              </section>

              {canReadPermissions && (
                <section className="space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">
                      Permission catalog
                    </h2>
                    <p className="mt-1 text-sm text-gray-500">
                      All registered permissions, grouped by resource. Assigned
                      status is shown for the selected role.
                    </p>
                  </div>

                  {Object.entries(permissionGroups).map(([resource, items]) => (
                    <PermissionGroup
                      key={resource}
                      title={formatResource(resource)}
                      permissions={items}
                      assignedKeys={assignedKeys}
                    />
                  ))}
                </section>
              )}
            </>
          )}

          {!detailLoading && !selectedRole && !detailError && (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              Select a role to view its details.
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-gray-400">
        Role definitions and permission assignments are read-only here. User
        role assignments are managed from the individual user details page.
      </p>
    </div>
  );
}
