
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  FileSearch,
  RefreshCw,
  Search,
  ShieldAlert,
  Network,
  Fingerprint,
  GitBranch,
} from "lucide-react";

import { getCorrelations } from "../services/api";
import "./CorrelationMap.css";

function riskClass(value) {
  const risk = String(value || "LOW").toLowerCase();

  return ["critical", "high", "medium", "low"].includes(risk)
    ? risk
    : "low";
}

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getFiles(item) {
  const files =
    item.related_files ||
    item.evidence_json?.related_files ||
    [];

  return Array.isArray(files) ? files : [];
}

function getEvidenceTypes(item) {
  const types =
    item.evidence_types ||
    item.evidence_json?.evidence_types ||
    [];

  return Array.isArray(types) ? types : [];
}

function getConfidence(item) {
  if (typeof item.confidence === "number") {
    const percentage = Math.round(
      item.confidence <= 1
        ? item.confidence * 100
        : item.confidence
    );

    return `${percentage}%`;
  }

  return "Not provided";
}

function getFileName(file) {
  if (typeof file === "string") return file;

  return file?.file_name || file?.name || "Artifact";
}

export default function CorrelationMap() {
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [risk, setRisk] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadCorrelations = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const result = await getCorrelations({
        search: search.trim() || undefined,
        risk: risk || undefined,
        page,
        page_size: 10,
      });

      setData(result);
    } catch (err) {
      if (err.response?.status === 401) {
        setError("Your session has expired. Please log in again.");
      } else {
        setError(
          err.response?.data?.detail ||
            "Unable to load correlation data. Check the backend connection and try again."
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search, risk, page]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      loadCorrelations();
    }, 300);

    return () => clearTimeout(timeout);
  }, [loadCorrelations]);

  const summary = data?.summary || {};
  const distribution = summary.risk_distribution || {};
  const items = data?.items || [];
  const pagination = data?.pagination || {};

  const total = summary.total_correlations ?? 0;

  const handleSearch = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleRisk = (value) => {
    setRisk(value);
    setPage(1);
  };

  return (
    <section className="correlation-page">
      <header className="correlation-header">
        <div>
          <div className="correlation-eyebrow">
            <Network size={15} />
            <span>THREAT INTELLIGENCE / CORRELATION ENGINE</span>
          </div>

          <h1>Correlation Map</h1>

          <p>
            Identify privacy exposures by connecting evidence
            discovered across multiple artifacts.
          </p>
        </div>

        <button
          className="correlation-refresh"
          onClick={() => loadCorrelations(true)}
          disabled={loading || refreshing}
          type="button"
        >
          <RefreshCw
            size={16}
            className={refreshing ? "correlation-spinning" : ""}
          />
          Refresh
        </button>
      </header>

      <div className="correlation-summary">
        <article className="correlation-stat">
          <div className="correlation-stat-icon">
            <Network size={19} />
          </div>
          <span>Total correlations</span>
          <strong>{total}</strong>
          <small>Recorded cross-artifact matches</small>
        </article>

        <article className="correlation-stat">
          <div className="correlation-stat-icon">
            <ShieldAlert size={19} />
          </div>
          <span>Critical</span>
          <strong>{distribution.CRITICAL ?? 0}</strong>
          <small>Critical-risk correlations</small>
        </article>

        <article className="correlation-stat">
          <div className="correlation-stat-icon">
            <Activity size={19} />
          </div>
          <span>High risk</span>
          <strong>{distribution.HIGH ?? 0}</strong>
          <small>High-risk correlations</small>
        </article>

        <article className="correlation-stat">
          <div className="correlation-stat-icon">
            <FileSearch size={19} />
          </div>
          <span>Other risks</span>
          <strong>
            {(distribution.MEDIUM ?? 0) + (distribution.LOW ?? 0)}
          </strong>
          <small>Medium and low risk</small>
        </article>
      </div>

      <div className="correlation-toolbar">
        <div className="correlation-search">
          <Search size={17} />
          <input
            type="search"
            placeholder="Search correlations..."
            value={search}
            onChange={(event) => handleSearch(event.target.value)}
            aria-label="Search correlations"
          />
        </div>

        <select
          value={risk}
          onChange={(event) => handleRisk(event.target.value)}
          aria-label="Filter by risk"
        >
          <option value="">All risk levels</option>
          <option value="CRITICAL">Critical</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
      </div>

      {error && (
        <div className="correlation-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadCorrelations(true)}
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="correlation-state">
          <RefreshCw
            className="correlation-spinning"
            size={25}
          />
          <strong>Loading correlation intelligence</strong>
          <span>Retrieving recorded matches from the backend.</span>
        </div>
      ) : !error && items.length === 0 ? (
        <div className="correlation-empty">
          <div className="correlation-empty-icon">
            <Network size={28} />
          </div>

          <h2>No correlations found</h2>

          <p>
            {search || risk
              ? "No recorded correlations match your current filters."
              : "No cross-artifact relationships have been recorded yet. Upload multiple related artifacts to let TraceShield identify matching evidence."}
          </p>

          <div className="correlation-empty-note">
            <FileSearch size={17} />
            <span>
              Correlations appear here only when the backend
              detects and records a relationship between artifacts.
            </span>
          </div>
        </div>
      ) : !error ? (
        <>
          <div className="correlation-results-heading">
            <div>
              <h2>Detected relationships</h2>
              <span>
                {pagination.total_items ?? items.length} recorded results
              </span>
            </div>
          </div>

          <div className="correlation-list">
            {items.map((item, index) => {
              const files = getFiles(item);
              const evidenceTypes = getEvidenceTypes(item);
              const level = riskClass(
                item.risk_level || item.severity
              );

              return (
                <article
                  className="correlation-card"
                  key={item.id ?? `${item.scan_id}-${index}`}
                >
                  <div className="correlation-card-top">
                    <div className="correlation-card-title">
                      <span className="correlation-node-icon">
                        <Network size={17} />
                      </span>

                      <div>
                        <strong>
                          Cross-artifact relationship detected
                        </strong>
                        <span>{formatDate(item.created_at)}</span>
                      </div>
                    </div>

                    <span className={`correlation-risk ${level}`}>
                      {level.toUpperCase()}
                    </span>
                  </div>

                  <div className="correlation-identity">
                    <div className="correlation-identity-label">
                      <Fingerprint size={17} />
                      <span>Matched identity</span>
                    </div>

                    <strong>
                      {item.identity || "Protected evidence"}
                    </strong>
                  </div>

                  <div className="correlation-match-method">
                    <div className="correlation-match-icon">
                      <GitBranch size={17} />
                    </div>

                    <div className="correlation-match-content">
                      <span>Match method</span>
                      <strong>
                        {item.match_method ||
                          "Matching evidence across artifacts"}
                      </strong>
                    </div>
                  </div>

                  <div className="correlation-connections">
                    <div className="correlation-connection-label">
                      <span>RELATED ARTIFACTS</span>
                      <span>{files.length} recorded</span>
                    </div>

                    {files.length > 0 ? (
                      <div className="correlation-file-list">
                        {files.map((file, fileIndex) => {
                          const name = getFileName(file);

                          return (
                            <div
                              className="correlation-file"
                              key={`${name}-${fileIndex}`}
                            >
                              <FileSearch size={15} />
                              <span>{name}</span>
                              <ArrowUpRight size={14} />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="correlation-muted">
                        Artifact names were not included in this record.
                      </p>
                    )}
                  </div>

                  {evidenceTypes.length > 0 && (
                    <div className="correlation-evidence">
                      <span>Evidence types</span>
                      <div>
                        {evidenceTypes.map((type, typeIndex) => (
                          <span key={`${type}-${typeIndex}`}>
                            {type}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="correlation-card-footer">
                    <span>
                      Scan ID: {item.scan_id ?? "Unavailable"}
                    </span>

                    <span className="correlation-confidence">
                      Confidence: {getConfidence(item)}
                      {item.confidence_label && (
                        <span className="correlation-confidence-label">
                          {item.confidence_label}
                        </span>
                      )}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="correlation-pagination">
            <span>
              Page {pagination.page ?? page} of{" "}
              {pagination.total_pages ?? 1}
            </span>

            <div>
              <button
                type="button"
                disabled={!pagination.has_previous}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </button>

              <button
                type="button"
                disabled={!pagination.has_next}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
