import { RefreshCw, Search, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { getApiError } from "../../../lib/axios.js";
import { adminService } from "../../../services/admin.service.js";

const STATUSES = ["PENDING_VERIFICATION", "ACTIVE", "SUSPENDED", "DISABLED"];

const INITIAL_FILTERS = {
  search: "",
  status: "",
  sortBy: "createdAt",
  sortOrder: "desc",
};

function formatDate(value) {
  if (!value) return "Never";

  return new Date(value).toLocaleString();
}

function formatStatus(status) {
  return status?.replaceAll("_", " ") || "Unknown";
}

function StatusBadge({ status }) {
  const styles = {
    ACTIVE: "bg-green-50 text-green-700 ring-green-600/20",
    SUSPENDED: "bg-red-50 text-red-700 ring-red-600/20",
    DISABLED: "bg-slate-100 text-slate-600 ring-slate-500/20",
    PENDING_VERIFICATION: "bg-amber-50 text-amber-700 ring-amber-600/20",
  };

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
        styles[status] || styles.DISABLED
      }`}
    >
      {formatStatus(status)}
    </span>
  );
}

function LoadingState() {
  return (
    <div className="py-16 text-center text-sm text-slate-500">
      Loading users...
    </div>
  );
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [searchInput, setSearchInput] = useState("");

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  //   const loadUsers = useCallback(async () => {
  //     setLoading(true);
  //     setError("");

  //     try {
  //       const params = {
  //         page,
  //         limit,
  //         sortBy: filters.sortBy,
  //         sortOrder: filters.sortOrder,
  //       };

  //       if (filters.search) params.search = filters.search;
  //       if (filters.status) params.status = filters.status;

  //       const response = await adminService.listUsers(params);

  //       setUsers(response.data);
  //       setPagination(response.pagination);
  //     } catch (err) {
  //       setError(getApiError(err).message);
  //       setUsers([]);
  //       setPagination(null);
  //     } finally {
  //       setLoading(false);
  //     }
  //   }, [page, limit, filters, refreshKey]);

  //   useEffect(() => {
  //     loadUsers();
  //   }, [loadUsers]);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchUsers() {
      setLoading(true);
      setError("");

      try {
        const params = {
          page,
          limit,
          sortBy: filters.sortBy,
          sortOrder: filters.sortOrder,
        };

        if (filters.search) params.search = filters.search;
        if (filters.status) params.status = filters.status;

        const response = await adminService.listUsers(params, {
          signal: controller.signal,
        });

        setUsers(response.data);
        setPagination(response.pagination);
      } catch (err) {
        if (controller.signal.aborted) return;

        setError(getApiError(err).message);
        setUsers([]);
        setPagination(null);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    fetchUsers();

    return () => controller.abort();
  }, [page, limit, filters, refreshKey]);

  function updateFilter(name, value) {
    setFilters((current) => ({
      ...current,
      [name]: value,
    }));
    setPage(1);
  }

  function handleSearch(event) {
    event.preventDefault();

    setFilters((current) => ({
      ...current,
      search: searchInput.trim(),
    }));

    setPage(1);
  }

  function clearFilters() {
    setSearchInput("");
    setFilters(INITIAL_FILTERS);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-medium text-indigo-600">Administration</p>

          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            User management
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Search, review, and manage registered accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <form
          onSubmit={handleSearch}
          className="grid gap-3 lg:grid-cols-[minmax(200px,1fr)_200px_180px_140px_auto]"
        >
          <label className="relative block">
            <span className="sr-only">Search users</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search email or name..."
              maxLength={254}
              className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </label>

          <label>
            <span className="sr-only">Filter by status</span>
            <select
              value={filters.status}
              onChange={(event) => updateFilter("status", event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="">All statuses</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {formatStatus(status)}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="sr-only">Sort users by</span>
            <select
              value={filters.sortBy}
              onChange={(event) => updateFilter("sortBy", event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="createdAt">Registration date</option>
              <option value="updatedAt">Last updated</option>
              <option value="email">Email</option>
              <option value="lastLoginAt">Last login</option>
            </select>
          </label>

          <label>
            <span className="sr-only">Sort direction</span>
            <select
              value={filters.sortOrder}
              onChange={(event) =>
                updateFilter("sortOrder", event.target.value)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Search
            </button>

            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
          </div>
        </form>
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 sm:flex-row sm:items-center"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRefreshKey((value) => value + 1)}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-semibold text-slate-900">Registered users</h2>
            <p className="mt-1 text-xs text-slate-500">
              {pagination
                ? `${pagination.totalItems} total users`
                : "User directory"}
            </p>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-600">
            Rows
            <select
              value={limit}
              onChange={(event) => {
                setLimit(Number(event.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>

        {loading ? (
          <LoadingState />
        ) : users.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <Users className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 font-semibold text-slate-900">
              No users found
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Try changing your search or filters.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">User</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Email verified</th>
                    <th className="px-5 py-3 font-semibold">Last login</th>
                    <th className="px-5 py-3 font-semibold">Registered</th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Action
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => {
                    const fullName = [user.firstName, user.lastName]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <tr key={user.id} className="hover:bg-slate-50">
                        <td className="px-5 py-4">
                          <p className="font-medium text-slate-900">
                            {fullName || "Unnamed user"}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {user.email}
                          </p>
                        </td>

                        <td className="px-5 py-4">
                          <StatusBadge status={user.status} />
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {user.emailVerifiedAt ? "Verified" : "Not verified"}
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {formatDate(user.lastLoginAt)}
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {formatDate(user.createdAt)}
                        </td>

                        <td className="px-5 py-4 text-right">
                          <Link
                            to={`/admin/users/${user.id}`}
                            className="font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                          >
                            View details
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col justify-between gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
              <p className="text-sm text-slate-500">
                Page {pagination?.page ?? page} of {pagination?.totalPages ?? 0}
                {" · "}
                {pagination?.totalItems ?? 0} users
              </p>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!pagination?.hasPreviousPage || loading}
                  onClick={() => setPage((current) => current - 1)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <button
                  type="button"
                  disabled={!pagination?.hasNextPage || loading}
                  onClick={() => setPage((current) => current + 1)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
