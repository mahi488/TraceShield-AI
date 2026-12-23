import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from "lucide-react";

import { getAuditLogs } from "../services/audit";
import "./AuditTrail.css";

const PAGE_SIZE = 20;

function getErrorMessage(error) {
  const detail = error?.response?.data?.detail;

  if (typeof detail === "string") return detail;

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg || String(item)).join("; ");
  }

  return (
    detail?.message ||
    error?.message ||
    "Unable to load security audit events. Please try again."
  );
}

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatAction(value) {
  return (value || "UNKNOWN_EVENT")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDetails(details) {
  if (!details || typeof details !== "object") {
    return "No additional metadata";
  }

  const entries = Object.entries(details);

  if (entries.length === 0) return "No additional metadata";

  return entries
    .map(([key, value]) => {
      const label = key.replaceAll("_", " ");
      const formattedValue =
        value === null || value === undefined
          ? "—"
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value);

      return `${label}: ${formattedValue}`;
    })
    .join(" · ");
}

function Pagination({ pagination, onPageChange }) {
  const page = pagination?.page || 1;
  const totalPages = Math.max(pagination?.total_pages || 0, 1);
  const total = pagination?.total || 0;

  return (
    <div className="audit-pagination">
      <span>
        Showing page {page} of {totalPages} · {total} events
      </span>

      <div className="audit-pagination-actions">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={16} />
        </button>

        <strong>{page}</strong>

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          aria-label="Next page"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export default function AuditTrail({ user }) {
  const canViewAuditTrail =
    user?.is_admin === true ||
    ["security analyst", "security manager"].includes(
      (user?.role || "").trim().toLowerCase()
    );

  const [events, setEvents] = useState([]);
  const [pagination, setPagination] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);

  const [actionInput, setActionInput] = useState("");
  const [actorInput, setActorInput] = useState("");
  const [outcomeInput, setOutcomeInput] = useState("");
  const [startDateInput, setStartDateInput] = useState("");
  const [endDateInput, setEndDateInput] = useState("");

  const [filters, setFilters] = useState({
    action: "",
    actor: "",
    outcome: "",
    start_date: "",
    end_date: "",
  });

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");

    const params = {
      page,
      page_size: PAGE_SIZE,
    };

    Object.entries(filters).forEach(([key, value]) => {
      if (value) params[key] = value;
    });

    try {
      const result = await getAuditLogs(params);
      setEvents(Array.isArray(result.items) ? result.items : []);
      setPagination(result.pagination || {});
    } catch (requestError) {
      setEvents([]);
      setPagination({});
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    if (canViewAuditTrail) {
      loadEvents();
    } else {
      setLoading(false);
      setError("Security audit trail access is required.");
    }
  }, [canViewAuditTrail, loadEvents]);

  const applyFilters = (event) => {
    event.preventDefault();
    setPage(1);
    setFilters({
      action: actionInput.trim(),
      actor: actorInput.trim(),
      outcome: outcomeInput,
      start_date: startDateInput,
      end_date: endDateInput,
    });
  };

  const clearFilters = () => {
    setActionInput("");
    setActorInput("");
    setOutcomeInput("");
    setStartDateInput("");
    setEndDateInput("");
    setPage(1);
    setFilters({
      action: "",
      actor: "",
      outcome: "",
      start_date: "",
      end_date: "",
    });
  };

  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const successfulEvents = events.filter(
    (event) => (event.outcome || "").toUpperCase() === "SUCCESS"
  ).length;
  const failedEvents = events.filter(
    (event) => (event.outcome || "").toUpperCase() === "FAILURE"
  ).length;

  if (!canViewAuditTrail) {
    return (
      <main className="audit-page">
        <div className="audit-message audit-error" role="alert">
          <AlertCircle size={18} />
          Security audit trail access is required.
        </div>
      </main>
    );
  }

  return (
    <main className="audit-page">
      <header className="audit-header">
        <div>
          <div className="audit-eyebrow">
            <ShieldCheck size={15} />
            SECURITY OPERATIONS · ORGANIZATION ACTIVITY
          </div>
          <h1>Security Audit Trail</h1>
          <p>
            Review a chronological record of security-sensitive activity
            across your organization.
          </p>
        </div>

        <button
          type="button"
          className="audit-refresh"
          onClick={loadEvents}
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? "audit-spin" : ""} />
          Refresh events
        </button>
      </header>

      <section className="audit-stats">
        <article className="audit-stat">
          <div className="audit-stat-icon">
            <ClipboardList size={19} />
          </div>
          <div>
            <span>Matching events</span>
            <strong>{(pagination.total || 0).toLocaleString()}</strong>
          </div>
        </article>

        <article className="audit-stat">
          <div className="audit-stat-icon audit-stat-success">
            <CheckCircle2 size={19} />
          </div>
          <div>
            <span>Success on this page</span>
            <strong>{successfulEvents}</strong>
          </div>
        </article>

        <article className="audit-stat">
          <div className="audit-stat-icon audit-stat-failure">
            <ShieldAlert size={19} />
          </div>
          <div>
            <span>Failures on this page</span>
            <strong>{failedEvents}</strong>
          </div>
        </article>

        <article className="audit-stat">
          <div className="audit-stat-icon">
            <Activity size={19} />
          </div>
          <div>
            <span>Current page</span>
            <strong>{pagination.page || page}</strong>
          </div>
        </article>
      </section>

      <section className="audit-section">
        <div className="audit-section-heading">
          <div>
            <h2>Activity records</h2>
            <p>
              Events are displayed newest first. This view is read-only.
            </p>
          </div>
          <span className="audit-count">
            {activeFilterCount
              ? `${activeFilterCount} filters active`
              : "All organization events"}
          </span>
        </div>

        <form className="audit-filters" onSubmit={applyFilters}>
          <label className="audit-filter-field audit-filter-search">
            <span>Action contains</span>
            <div>
              <Search size={15} />
              <input
                type="search"
                value={actionInput}
                onChange={(event) => setActionInput(event.target.value)}
                placeholder="e.g. LOGIN, REPORT..."
                maxLength={80}
              />
            </div>
          </label>

          <label className="audit-filter-field audit-filter-search">
            <span>Actor name</span>
            <div>
              <UserRound size={15} />
              <input
                type="search"
                value={actorInput}
                onChange={(event) => setActorInput(event.target.value)}
                placeholder="Search user..."
                maxLength={120}
              />
            </div>
          </label>

          <label className="audit-filter-field">
            <span>Outcome</span>
            <select
              value={outcomeInput}
              onChange={(event) => setOutcomeInput(event.target.value)}
            >
              <option value="">All outcomes</option>
              <option value="SUCCESS">Success</option>
              <option value="FAILURE">Failure</option>
            </select>
          </label>

          <label className="audit-filter-field">
            <span>From date</span>
            <div className="audit-date-input">
              <CalendarDays size={15} />
              <input
                type="date"
                value={startDateInput}
                onChange={(event) => setStartDateInput(event.target.value)}
              />
            </div>
          </label>

          <label className="audit-filter-field">
            <span>To date</span>
            <div className="audit-date-input">
              <CalendarDays size={15} />
              <input
                type="date"
                value={endDateInput}
                min={startDateInput || undefined}
                onChange={(event) => setEndDateInput(event.target.value)}
              />
            </div>
          </label>

          <div className="audit-filter-actions">
            <button type="submit" className="audit-apply-button">
              <Filter size={15} />
              Apply filters
            </button>
            <button
              type="button"
              className="audit-clear-button"
              onClick={clearFilters}
            >
              Clear
            </button>
          </div>
        </form>

        {error && (
          <div className="audit-message audit-error" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="audit-empty">
            <RefreshCw size={23} className="audit-spin" />
            <p>Loading security events...</p>
          </div>
        ) : events.length === 0 ? (
          <div className="audit-empty">
            <ClipboardList size={27} />
            <h3>No audit events found</h3>
            <p>
              Try adjusting the filters or check again after security activity
              has been recorded.
            </p>
          </div>
        ) : (
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Actor</th>
                  <th>Target</th>
                  <th>Outcome</th>
                  <th>Timestamp</th>
                  <th>Metadata</th>
                </tr>
              </thead>
              <tbody>
                {events.map((item) => {
                  const isSuccess =
                    (item.outcome || "").toUpperCase() === "SUCCESS";

                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="audit-event-cell">
                          <span className="audit-event-icon">
                            <Activity size={15} />
                          </span>
                          <div>
                            <strong>{formatAction(item.action)}</strong>
                            <small>Event #{item.id}</small>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div className="audit-actor-cell">
                          <strong>{item.actor_name || "Unknown user"}</strong>
                          <span>
                            {item.actor_role || "Role unavailable"}
                          </span>
                        </div>
                      </td>

                      <td>
                        <span className="audit-target">
                          {item.target_type || "—"}
                          {item.target_id ? ` · ${item.target_id}` : ""}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`audit-outcome ${
                            isSuccess ? "is-success" : "is-failure"
                          }`}
                        >
                          {isSuccess ? (
                            <CheckCircle2 size={13} />
                          ) : (
                            <AlertCircle size={13} />
                          )}
                          {item.outcome || "UNKNOWN"}
                        </span>
                      </td>

                      <td>
                        <div className="audit-time-cell">
                          <Clock3 size={14} />
                          <span>{formatDate(item.created_at)}</span>
                        </div>
                      </td>

                      <td>
                        <span
                          className="audit-details"
                          title={formatDetails(item.details)}
                        >
                          {formatDetails(item.details)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && (
          <Pagination pagination={pagination} onPageChange={setPage} />
        )}
      </section>

      <footer className="audit-footer">
        <ShieldCheck size={15} />
        Organization-scoped · Read-only security history
      </footer>
    </main>
  );
}
