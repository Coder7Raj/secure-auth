import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { adminService } from "../../../services/admin.service";

const INITIAL_FILTERS = {
  actorUserId: "",
  targetUserId: "",
  action: "",
  resource: "",
  startDate: "",
  endDate: "",
};

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function shortenId(value) {
  if (!value) return "—";
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

function Metadata({ value }) {
  if (!value || typeof value !== "object") {
    return <span className="text-gray-400">—</span>;
  }

  return (
    <details className="max-w-xs">
      <summary className="cursor-pointer text-sm font-medium text-blue-700 hover:text-blue-900">
        View metadata
      </summary>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState(null);

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(INITIAL_FILTERS);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [sortOrder, setSortOrder] = useState("desc");

  //   const [loading, setLoading] = useState(true);
  //   const [error, setError] = useState("");
  //   const [refreshKey, setRefreshKey] = useState(0);

  //   const loadLogs = useCallback(async () => {
  //     setLoading(true);
  //     setError("");

  //     const params = {
  //       page,
  //       limit,
  //       sortOrder,
  //     };

  //     for (const [key, value] of Object.entries(appliedFilters)) {
  //       if (value.trim()) {
  //         params[key] = value.trim();
  //       }
  //     }

  //     try {
  //       const response = await adminService.listAuditLogs(params);

  //       setLogs(response.data || []);
  //       setPagination(response.pagination || null);
  //     } catch (err) {
  //       setLogs([]);
  //       setPagination(null);

  //       setError(
  //         err.response?.data?.message ||
  //           "Failed to load audit logs. Please try again.",
  //       );
  //     } finally {
  //       setLoading(false);
  //     }
  //   }, [page, limit, sortOrder, appliedFilters, refreshKey]);

  //   useEffect(() => {
  //     loadLogs();
  //   }, [loadLogs]);.

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [validationError, setValidationError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // useEffect(() => {
  //   let cancelled = false;

  //   const loadLogs = async () => {
  //     setLoading(true);
  //     setError("");

  //     const params = {
  //       page,
  //       limit,
  //       sortOrder,
  //     };

  //     for (const [key, value] of Object.entries(appliedFilters)) {
  //       if (value.trim()) {
  //         params[key] = value.trim();
  //       }
  //     }

  //     try {
  //       const response = await adminService.listAuditLogs(params);

  //       if (cancelled) return;

  //       setLogs(response.data || []);
  //       setPagination(response.pagination || null);
  //     } catch (err) {
  //       if (cancelled) return;

  //       setLogs([]);
  //       setPagination(null);

  //       setError(
  //         err.response?.data?.message ||
  //           "Failed to load audit logs. Please try again.",
  //       );
  //     } finally {
  //       if (!cancelled) {
  //         setLoading(false);
  //       }
  //     }
  //   };

  //   loadLogs();

  //   return () => {
  //     cancelled = true;
  //   };
  // }, [page, limit, sortOrder, appliedFilters, refreshKey]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadLogs() {
      setLoading(true);
      setError("");

      const params = {
        page,
        limit,
        sortOrder,
      };

      for (const [key, value] of Object.entries(appliedFilters)) {
        if (value.trim()) {
          params[key] = value.trim();
        }
      }

      try {
        const response = await adminService.listAuditLogs(params, {
          signal: controller.signal,
        });

        setLogs(response.data || []);
        setPagination(response.pagination || null);
      } catch (err) {
        if (controller.signal.aborted) return;

        setLogs([]);
        setPagination(null);

        setError(
          err.response?.data?.message ||
            "Failed to load audit logs. Please try again.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadLogs();

    return () => controller.abort();
  }, [page, limit, sortOrder, appliedFilters, refreshKey]);
  const updateFilter = (key, value) => {
    setFilters((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const applyFilters = (event) => {
    event.preventDefault();

    if (
      filters.startDate &&
      filters.endDate &&
      filters.startDate > filters.endDate
    ) {
      setValidationError("Start date cannot be later than end date.");
      return;
    }

    setValidationError("");
    setError("");

    setAppliedFilters({ ...filters });
    setPage(1);
  };

  const clearFilters = () => {
    setFilters(INITIAL_FILTERS);
    setAppliedFilters(INITIAL_FILTERS);
    setPage(1);
    setError("");
    setValidationError("");
  };

  const hasFilters = Object.values(appliedFilters).some(
    (value) => value.trim() !== "",
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/admin/dashboard"
            className="mb-3 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
          >
            <ArrowLeft size={16} />
            Back to admin dashboard
          </Link>

          <div className="flex items-center gap-3">
            <ShieldCheck className="text-gray-700" size={25} />
            <h1 className="text-2xl font-bold text-gray-900">Audit logs</h1>
          </div>

          <p className="mt-1 text-sm text-gray-500">
            Review recorded security and administrative events.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-semibold text-gray-900">Filter audit events</h2>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900"
            >
              <X size={15} />
              Clear filters
            </button>
          )}
        </div>

        <form onSubmit={applyFilters} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="audit-action"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Action
              </label>
              <input
                id="audit-action"
                value={filters.action}
                onChange={(event) => updateFilter("action", event.target.value)}
                maxLength={100}
                placeholder="e.g. USER_STATUS_CHANGED"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="audit-resource"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Resource
              </label>
              <input
                id="audit-resource"
                value={filters.resource}
                onChange={(event) =>
                  updateFilter("resource", event.target.value)
                }
                maxLength={100}
                placeholder="e.g. USER"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="audit-actor"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Actor user ID
              </label>
              <input
                id="audit-actor"
                value={filters.actorUserId}
                onChange={(event) =>
                  updateFilter("actorUserId", event.target.value)
                }
                placeholder="Actor UUID"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="audit-target"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Target user ID
              </label>
              <input
                id="audit-target"
                value={filters.targetUserId}
                onChange={(event) =>
                  updateFilter("targetUserId", event.target.value)
                }
                placeholder="Target UUID"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="audit-start-date"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Start date
              </label>
              <input
                id="audit-start-date"
                type="date"
                value={filters.startDate}
                onChange={(event) =>
                  updateFilter("startDate", event.target.value)
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="audit-end-date"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                End date
              </label>
              <input
                id="audit-end-date"
                type="date"
                value={filters.endDate}
                onChange={(event) =>
                  updateFilter("endDate", event.target.value)
                }
                // min={filters.startDate || undefined}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
              />
            </div>
          </div>
          {validationError && (
            <p role="alert" className="text-sm text-red-600">
              {validationError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
            >
              <Search size={15} />
              Apply filters
            </button>

            <span className="text-xs text-gray-500">
              User ID filters must contain valid UUIDs.
            </span>
          </div>
        </form>
      </section>

      {/* Results controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-gray-900">Recorded events</h2>
          <p className="text-sm text-gray-500">
            {pagination
              ? `${pagination.totalItems} total events`
              : "Audit event history"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-600">
            Rows
            <select
              value={limit}
              onChange={(event) => {
                setLimit(Number(event.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 bg-white px-2 py-2"
            >
              {[10, 20, 50, 100].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-sm text-gray-600">
            Order
            <select
              value={sortOrder}
              onChange={(event) => {
                setSortOrder(event.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 bg-white px-2 py-2"
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </label>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
          <button
            type="button"
            onClick={() => setRefreshKey((value) => value + 1)}
            className="ml-2 font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Audit table */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-gray-500">
            <RefreshCw size={19} className="animate-spin" />
            Loading audit logs...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center">
            <ShieldCheck className="mx-auto text-gray-300" size={32} />
            <p className="mt-3 font-medium text-gray-800">
              No audit logs found
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Try changing or clearing your filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="border-b bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="p-4">Action</th>
                  <th className="p-4">Resource</th>
                  <th className="p-4">Actor</th>
                  <th className="p-4">Target</th>
                  <th className="p-4">IP address</th>
                  <th className="p-4">Date</th>
                  <th className="p-4">Details</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {logs.map((log) => (
                  <tr key={log.id} className="align-top hover:bg-gray-50">
                    <td className="p-4">
                      <span className="font-semibold text-gray-900">
                        {log.action}
                      </span>
                      <p className="mt-1 text-xs text-gray-400">
                        {shortenId(log.id)}
                      </p>
                    </td>

                    <td className="p-4">
                      <p className="font-medium text-gray-800">
                        {log.resource || "—"}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {shortenId(log.resourceId)}
                      </p>
                    </td>

                    <td className="p-4">
                      <p className="text-gray-800">
                        {log.actor?.email || "System / unknown"}
                      </p>
                      <p className="mt-1 text-xs text-gray-400">
                        {shortenId(log.actorUserId)}
                      </p>
                    </td>

                    <td className="p-4">
                      <p className="text-gray-800">
                        {log.target?.email || "—"}
                      </p>
                      <p className="mt-1 text-xs text-gray-400">
                        {shortenId(log.targetUserId)}
                      </p>
                    </td>

                    <td className="p-4 text-gray-600">
                      {log.ipAddress || "—"}
                    </td>

                    <td className="whitespace-nowrap p-4 text-gray-600">
                      {formatDate(log.createdAt)}
                    </td>

                    <td className="p-4">
                      <Metadata value={log.metadata} />
                      {log.userAgent && (
                        <details className="mt-2 max-w-xs">
                          <summary className="cursor-pointer text-xs text-gray-500">
                            User agent
                          </summary>
                          <p className="mt-1 wrap-break-word text-xs text-gray-500">
                            {log.userAgent}
                          </p>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && pagination && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-4">
            <p className="text-sm text-gray-500">
              Page {pagination.page} of {pagination.totalPages}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!pagination.hasPreviousPage}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Previous
              </button>

              <button
                type="button"
                disabled={!pagination.hasNextPage}
                onClick={() => setPage((value) => value + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
