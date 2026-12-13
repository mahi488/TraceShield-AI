import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileSearch,
  Filter,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { getScanDetails, getScanHistory } from "../services/api";
import "./ScanHistory.css";

const PAGE_SIZE = 10;

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
};

const riskClass = (value) => {
  const risk = String(value || "low").toLowerCase();
  return ["critical", "high", "medium", "low"].includes(risk) ? risk : "low";
};

const displayValue = (value) =>
  value === null || value === undefined || value === "" ? "—" : value;

export default function ScanHistory() {
  const [search, setSearch] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState({ items: [], pagination: {} });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selectedScan, setSelectedScan] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");

  const loadHistory = useCallback(async ({ quiet = false } = {}) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const data = await getScanHistory({
        search: search.trim() || undefined,
        risk_level: riskLevel || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      setHistory({
        items: Array.isArray(data?.items) ? data.items : [],
        pagination: data?.pagination || {},
      });
    } catch (err) {
      setError(
        err?.response?.data?.detail ||
          err?.message ||
          "Unable to load scan history. Please try again."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, riskLevel, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => loadHistory(), 300);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  const openDetails = async (scanId) => {
    setSelectedScan(null);
    setDetailsError("");
    setDetailsLoading(true);
    try {
      const data = await getScanDetails(scanId);
      setSelectedScan(data);
    } catch (err) {
      setDetailsError(
        err?.response?.data?.detail ||
          err?.message ||
          "Unable to load scan details."
      );
    } finally {
      setDetailsLoading(false);
    }
  };

  const pagination = history.pagination || {};
  const totalPages = Math.max(1, Number(pagination.total_pages || 1));
  const currentPage = Number(pagination.page || page);
  const totalScans = Number(pagination.total_items ?? pagination.total ?? 0);
  const scan = selectedScan?.scan;
  const findings = selectedScan?.findings || [];
  const correlations = selectedScan?.correlations || [];

  return (
    <section className="scan-history-page">
      <div className="history-heading">
        <div>
          <div className="history-eyebrow">ACTIVITY</div>
          <h1>Scan history</h1>
          <p>Review completed scans, inspect findings, and trace cross-artifact links.</p>
        </div>
        <button
          className="history-refresh"
          type="button"
          onClick={() => loadHistory({ quiet: true })}
          disabled={loading || refreshing}
        >
          {refreshing ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}
          Refresh
        </button>
      </div>

      <div className="history-summary">
        <div className="history-summary-card">
          <span className="history-summary-icon"><FileSearch size={18} /></span>
          <div><span className="history-summary-label">Total scans</span><strong>{loading ? "—" : totalScans}</strong></div>
        </div>
        <div className="history-summary-card">
          <span className="history-summary-icon"><ShieldCheck size={18} /></span>
          <div><span className="history-summary-label">Current page</span><strong>{loading ? "—" : `${history.items.length} records`}</strong></div>
        </div>
        <div className="history-summary-card">
          <span className="history-summary-icon"><CalendarDays size={18} /></span>
          <div><span className="history-summary-label">Page</span><strong>{loading ? "—" : `${currentPage} / ${totalPages}`}</strong></div>
        </div>
      </div>

      <div className="history-toolbar">
        <label className="history-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder="Search by scan ID or file name"
            aria-label="Search scan history"
          />
          {search && <button type="button" onClick={() => { setSearch(""); setPage(1); }} aria-label="Clear search"><X size={15} /></button>}
        </label>
        <label className="history-filter">
          <Filter size={16} />
          <select value={riskLevel} onChange={(event) => { setRiskLevel(event.target.value); setPage(1); }} aria-label="Filter by risk level">
            <option value="">All risk levels</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </label>
      </div>

      {error && (
        <div className="history-alert" role="alert">
          <AlertCircle size={18} /><span>{error}</span>
          <button type="button" onClick={() => loadHistory()} className="history-retry">Try again</button>
        </div>
      )}

      <div className="history-table-wrap">
        <table className="history-table">
          <thead>
            <tr><th>Scan</th><th>Date &amp; time</th><th>Files</th><th>Findings</th><th>Risk score</th><th>Risk level</th><th>Status</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="8" className="history-state"><LoaderCircle className="spin" size={22} />Loading scan history…</td></tr>
            ) : !error && history.items.length === 0 ? (
              <tr><td colSpan="8" className="history-state"><FileSearch size={25} /><strong>No scans found</strong><span>Scans will appear here after files are analyzed.</span></td></tr>
            ) : history.items.map((item) => (
              <tr key={item.scan_id}>
                <td><span className="history-scan-id">#{item.scan_id}</span></td>
                <td className="history-date"><Clock3 size={14} />{formatDate(item.created_at)}</td>
                <td>{displayValue(item.total_files)}</td>
                <td>{displayValue(item.detections_count)}</td>
                <td><strong>{displayValue(item.risk_score)}</strong></td>
                <td><span className={`history-risk ${riskClass(item.risk_level)}`}>{item.risk_level || "LOW"}</span></td>
                <td><span className="history-status">{item.status || "completed"}</span></td>
                <td><button className="history-view" type="button" onClick={() => openDetails(item.scan_id)}>View details <ChevronRight size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="history-pagination">
        <span>{loading ? "Loading…" : `Showing ${history.items.length} of ${totalScans} scans`}</span>
        <div>
          <button type="button" aria-label="Previous page" disabled={loading || currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={17} /></button>
          <span>Page {currentPage} of {totalPages}</span>
          <button type="button" aria-label="Next page" disabled={loading || currentPage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}><ChevronRight size={17} /></button>
        </div>
      </div>

      {(detailsLoading || selectedScan || detailsError) && (
        <div className="history-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSelectedScan(null); setDetailsError(""); } }}>
          <aside className="history-drawer" role="dialog" aria-modal="true" aria-label="Scan details">
            <div className="history-drawer-header">
              <div><span className="history-eyebrow">SCAN DETAILS</span><h2>{scan ? `Scan #${scan.scan_id}` : "Scan details"}</h2></div>
              <button type="button" className="history-close" onClick={() => { setSelectedScan(null); setDetailsError(""); }} aria-label="Close details"><X size={19} /></button>
            </div>
            {detailsLoading ? <div className="history-drawer-state"><LoaderCircle className="spin" size={24} />Loading details…</div> : detailsError ? <div className="history-alert"><AlertCircle size={18} />{detailsError}</div> : scan && (
              <>
                <div className="detail-metrics">
                  <div><span>Date</span><strong>{formatDate(scan.created_at)}</strong></div>
                  <div><span>Files scanned</span><strong>{displayValue(scan.total_files)}</strong></div>
                  <div><span>Risk score</span><strong>{displayValue(scan.risk_score)}</strong></div>
                  <div><span>Risk level</span><strong><span className={`history-risk ${riskClass(scan.risk_level)}`}>{scan.risk_level}</span></strong></div>
                </div>
                <section className="detail-section">
                  <div className="detail-section-heading"><h3>Detected findings</h3><span>{findings.length}</span></div>
                  {findings.length === 0 ? <p className="detail-empty">No individual findings recorded for this scan.</p> : findings.map((finding, index) => (
                    <article className="detail-finding" key={finding.id || index}>
                      <div className="detail-finding-top"><strong>{finding.detection_type || "Detection"}</strong><span className={`history-risk ${riskClass(finding.severity)}`}>{finding.severity || "—"}</span></div>
                      <p>{finding.description || "Sensitive information detected."}</p>
                      <div className="detail-finding-meta"><span>{finding.file_name || "Unknown file"}</span><span>{finding.confidence == null ? "—" : `${Math.round(Number(finding.confidence) * 100)}% confidence`}</span></div>
                      {finding.masked_value && <code>{finding.masked_value}</code>}
                    </article>
                  ))}
                </section>
                <section className="detail-section">
                  <div className="detail-section-heading"><h3>Cross-artifact correlations</h3><span>{correlations.length}</span></div>
                  {correlations.length === 0 ? <p className="detail-empty">No cross-artifact correlations found.</p> : correlations.map((correlation, index) => (
                    <article className="detail-finding correlation-finding" key={correlation.id || index}>
                      <div className="detail-finding-top"><strong><ShieldAlert size={15} />{correlation.detection_type || "Correlation"}</strong><span className={`history-risk ${riskClass(correlation.severity)}`}>{correlation.severity || "—"}</span></div>
                      <p>{correlation.description || "Related identity evidence found across multiple artifacts."}</p>
                      <div className="detail-finding-meta"><span>{correlation.file_name || "Multiple files"}</span><span>{correlation.confidence == null ? "—" : `${Math.round(Number(correlation.confidence) * 100)}% confidence`}</span></div>
                      {correlation.masked_value && <code>{correlation.masked_value}</code>}
                    </article>
                  ))}
                </section>
              </>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
