
import { useCallback, useEffect, useState } from "react";
import {
  Download,
  FileText,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Plus,
  CalendarDays,
  Files,
} from "lucide-react";

import {
  getReports,
  getScanHistory,
  generateReport,
  downloadReport,
} from "../services/api";

import "./Reports.css";

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString();
}

// Convert FastAPI validation errors and JavaScript errors
// into readable text instead of passing objects to React.
function getErrorMessage(error) {
  const detail = error?.response?.data?.detail;

  if (typeof detail === "string") {
    return detail;
  }

  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === "string") return item;

        if (item && typeof item === "object") {
          const location = Array.isArray(item.loc)
            ? item.loc.join(" → ")
            : "";

          const message =
            item.msg ||
            item.message ||
            "Invalid request";

          return location
            ? `${location}: ${message}`
            : message;
        }

        return String(item);
      })
      .join("; ");
  }

  if (detail && typeof detail === "object") {
    return (
      detail.message ||
      detail.msg ||
      JSON.stringify(detail)
    );
  }

  return (
    error?.message ||
    "Something went wrong. Please try again."
  );
}

function getScanId(scan) {
  return scan?.scan_id ?? scan?.id;
}

export default function Reports() {
  const [reports, setReports] = useState([]);
  const [scans, setScans] = useState([]);

  const [selectedScan, setSelectedScan] = useState("");
  const [reportTitle, setReportTitle] = useState("");

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Load reports and completed scan history.
  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [reportData, scanData] = await Promise.all([
        getReports({
          page: 1,
          page_size: 50,
        }),
        getScanHistory({
          page: 1,
          page_size: 50,
        }),
      ]);

      const reportItems = Array.isArray(reportData.items)
        ? reportData.items
        : [];

      const scanItems = Array.isArray(scanData.items)
        ? scanData.items
        : [];

      setReports(reportItems);
      setScans(scanItems);

      setSelectedScan((current) => {
        const currentExists = scanItems.some(
          (scan) => String(getScanId(scan)) === current
        );

        if (current && currentExists) {
          return current;
        }

        const firstScanId = getScanId(scanItems[0]);

        return firstScanId != null
          ? String(firstScanId)
          : "";
      });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Generate a PDF report.
  const handleGenerate = async (event) => {
    event.preventDefault();

    if (!selectedScan) {
      setError(
        "Select a completed scan before generating a report."
      );
      return;
    }

    setGenerating(true);
    setError("");
    setSuccess("");

    try {
      const payload = {
        scan_id: Number(selectedScan),
      };

      if (reportTitle.trim()) {
        payload.title = reportTitle.trim();
      }

      const result = await generateReport(payload);

      setSuccess(
        result.message ||
        "Your PDF report was generated successfully."
      );

      setReportTitle("");

      await loadData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setGenerating(false);
    }
  };

  // Download an existing PDF report.
  const handleDownload = async (report) => {
    setDownloadingId(report.id);
    setError("");

    try {
      const blob = await downloadReport(report.id);

      if (!(blob instanceof Blob) || blob.size === 0) {
        throw new Error(
          "The downloaded report is empty or invalid."
        );
      }

      const fileUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      const safeTitle = (report.title || "TraceShield_Report")
        .replace(/[^a-z0-9_-]/gi, "_");

      link.href = fileUrl;
      link.download = `${safeTitle}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      // Allow the browser to start downloading before cleanup.
      window.setTimeout(() => {
        window.URL.revokeObjectURL(fileUrl);
      }, 1000);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setDownloadingId(null);
    }
  };

  const totalReports = reports.length;
  const availableScans = scans.length;

  return (
    <main className="reports-page">
      {/* HEADER */}
      <header className="reports-header">
        <div>
          <div className="reports-eyebrow">
            <ShieldCheck size={15} />
            SECURITY DOCUMENTATION
          </div>

          <h1>Reports</h1>

          <p>
            Generate, access and manage PDF security assessment
            reports from your completed scans.
          </p>
        </div>

        <button
          type="button"
          className="reports-refresh"
          onClick={loadData}
          disabled={loading}
        >
          <RefreshCw
            size={16}
            className={loading ? "reports-spin" : ""}
          />
          Refresh
        </button>
      </header>

      {/* STATISTICS */}
      <section className="reports-stats">
        <article className="reports-stat">
          <div className="reports-stat-icon">
            <FileText size={19} />
          </div>

          <div>
            <span>Generated reports</span>
            <strong>{totalReports}</strong>
          </div>
        </article>

        <article className="reports-stat">
          <div className="reports-stat-icon">
            <Files size={19} />
          </div>

          <div>
            <span>Available scans</span>
            <strong>{availableScans}</strong>
          </div>
        </article>

        <article className="reports-stat">
          <div className="reports-stat-icon">
            <ShieldCheck size={19} />
          </div>

          <div>
            <span>Report format</span>
            <strong>PDF</strong>
          </div>
        </article>
      </section>

      {/* REPORT GENERATOR */}
      <section className="reports-generator">
        <div className="reports-section-heading">
          <div className="reports-heading-icon">
            <Plus size={18} />
          </div>

          <div>
            <h2>Generate a report</h2>
            <p>
              Create a downloadable PDF from an existing scan.
            </p>
          </div>
        </div>

        <form
          className="reports-form"
          onSubmit={handleGenerate}
        >
          <label>
            Select scan

            <select
              value={selectedScan}
              onChange={(event) =>
                setSelectedScan(event.target.value)
              }
              disabled={generating || scans.length === 0}
            >
              {scans.length === 0 && (
                <option value="">
                  No scans available
                </option>
              )}

              {scans.map((scan) => {
                const scanId = getScanId(scan);

                return (
                  <option
                    key={scanId}
                    value={String(scanId)}
                  >
                    {`Scan #${scanId} · ${
                      scan.risk_level || "Unrated"
                    } · ${formatDate(scan.created_at)}`}
                  </option>
                );
              })}
            </select>
          </label>

          <label>
            Report title

            <input
              type="text"
              value={reportTitle}
              onChange={(event) =>
                setReportTitle(event.target.value)
              }
              placeholder="Optional custom report title"
              maxLength={200}
              disabled={generating}
            />
          </label>

          <button
            type="submit"
            className="reports-generate-button"
            disabled={generating || !selectedScan}
          >
            {generating ? (
              <>
                <RefreshCw
                  size={16}
                  className="reports-spin"
                />
                Generating...
              </>
            ) : (
              <>
                <FileText size={16} />
                Generate PDF
              </>
            )}
          </button>
        </form>

        {scans.length === 0 && !loading && (
          <p className="reports-inline-note">
            Complete a security scan before generating your first report.
          </p>
        )}
      </section>

      {/* ERROR MESSAGE */}
      {error && (
        <div
          className="reports-message reports-error"
          role="alert"
        >
          <AlertCircle size={17} />
          <span>{error}</span>
        </div>
      )}

      {/* SUCCESS MESSAGE */}
      {success && (
        <div
          className="reports-message reports-success"
          role="status"
        >
          <ShieldCheck size={17} />
          <span>{success}</span>
        </div>
      )}

      {/* REPORT HISTORY */}
      <section className="reports-history">
        <div className="reports-history-heading">
          <div>
            <h2>Report history</h2>
            <p>
              Previously generated security assessment documents.
            </p>
          </div>

          <span className="reports-count">
            {totalReports} {totalReports === 1 ? "report" : "reports"}
          </span>
        </div>

        {loading ? (
          <div className="reports-empty">
            <RefreshCw
              size={22}
              className="reports-spin"
            />
            <p>Loading report history...</p>
          </div>
        ) : reports.length === 0 ? (
          <div className="reports-empty">
            <div className="reports-empty-icon">
              <FileText size={25} />
            </div>

            <h3>No reports generated yet</h3>

            <p>
              Choose one of your completed scans above to create
              your first PDF report.
            </p>
          </div>
        ) : (
          <div className="reports-table-wrap">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>Report</th>
                  <th>Scan</th>
                  <th>Format</th>
                  <th>Generated</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {reports.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <div className="reports-name-cell">
                        <div className="reports-file-icon">
                          <FileText size={17} />
                        </div>

                        <div>
                          <strong>
                            {report.title || `Report #${report.id}`}
                          </strong>

                          <span>
                            Report #{report.id}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="reports-scan-id">
                        #{report.scan_id}
                      </span>
                    </td>

                    <td>
                      <span className="reports-format">
                        {(report.report_format || "PDF").toUpperCase()}
                      </span>
                    </td>

                    <td>
                      <span className="reports-date">
                        <CalendarDays size={14} />
                        {formatDate(report.created_at)}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="reports-download-button"
                        onClick={() => handleDownload(report)}
                        disabled={downloadingId === report.id}
                      >
                        {downloadingId === report.id ? (
                          <RefreshCw
                            size={15}
                            className="reports-spin"
                          />
                        ) : (
                          <Download size={15} />
                        )}

                        {downloadingId === report.id
                          ? "Preparing"
                          : "Download"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
