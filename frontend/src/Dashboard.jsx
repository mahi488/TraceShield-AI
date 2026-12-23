
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Shield,
  LayoutDashboard,
  ScanSearch,
  Network,
  FileText,
  Settings,
  Users,
  Search,
  ShieldAlert,
  ShieldCheck,
  Activity,
  ArrowUpRight,
  ChevronRight,
  Zap,
  Menu,
  X,
  RefreshCw,
  AlertCircle,
  Clock3,
  ClipboardList,
} from "lucide-react";

import FileScanner from "./components/FileScanner";
import ScanHistory from "./components/ScanHistory";
import CorrelationMap from "./components/CorrelationMap";
import Reports from "./components/Reports";
import Notifications from "./components/Notifications";
import SettingsPage from "./components/Settings";
import AdminPanel from "./components/AdminPanel";
import AuditTrail from "./components/AuditTrail";

import { getDashboardOverview } from "./services/api";
import "./App.css";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "File Scanner", icon: ScanSearch },
  { label: "Scan History", icon: Clock3 },
  { label: "Correlation Map", icon: Network },
  { label: "Reports", icon: FileText },
];

const riskLevels = [
  { label: "Critical", key: "CRITICAL", colorClass: "critical-bar" },
  { label: "High", key: "HIGH", colorClass: "high-bar" },
  { label: "Medium", key: "MEDIUM", colorClass: "medium-bar" },
  { label: "Low", key: "LOW", colorClass: "low-bar" },
];

function getInitials(user) {
  const name = user?.full_name?.trim();

  if (name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
  }

  return user?.email?.slice(0, 2).toUpperCase() || "TS";
}

function formatDate(dateValue) {
  if (!dateValue) return "Date unavailable";

  const date = new Date(dateValue);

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

function getRiskClass(riskLevel) {
  const level = (riskLevel || "LOW").toLowerCase();

  if (["critical", "high", "medium", "low"].includes(level)) {
    return level;
  }

  return "low";
}

function Dashboard({ user, onLogout, onUserUpdated }) {
  const [activePage, setActivePage] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);

  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const canViewAuditTrail =
    user?.is_admin === true ||
    ["security analyst", "security manager"].includes(
      (user?.role || "").trim().toLowerCase()
    );

  useEffect(() => {
    if (
      (activePage === "Administration" && user?.is_admin !== true) ||
      (activePage === "Security Audit Trail" && !canViewAuditTrail)
    ) {
      setActivePage("Overview");
    }
  }, [activePage, user?.is_admin, canViewAuditTrail]);

  useEffect(() => {
    let cancelled = false;

    const loadDashboard = async () => {
      setLoading(true);
      setError("");

      try {
        const data = await getDashboardOverview();

        if (!cancelled) {
          setDashboardData(data);
        }
      } catch (requestError) {
        if (!cancelled) {
          const message =
            requestError.response?.data?.detail ||
            requestError.message ||
            "Unable to load dashboard data.";

          setError(message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const refreshDashboard = () => {
    setRefreshKey((current) => current + 1);
  };

  const openScanner = () => {
    setActivePage("File Scanner");
    setMenuOpen(false);
  };

  const displayName =
    user?.full_name?.trim() ||
    user?.email ||
    "TraceShield User";

  const displayRole = user?.role || "Employee";
  const initials = getInitials(user);

  const summary = dashboardData?.summary || {};

  const totalScans = summary.total_scans || 0;
  const filesScanned = summary.files_scanned || 0;
  const findingsDetected = summary.findings_detected || 0;
  const correlationsIdentified =
    summary.correlations_identified || 0;

  const riskDistribution =
    dashboardData?.risk_distribution || {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };

  const recentScans = dashboardData?.recent_scans || [];

  const totalRiskScans = riskLevels.reduce(
    (total, risk) =>
      total + (riskDistribution[risk.key] || 0),
    0
  );

  const stats = [
    {
      title: "Files Scanned",
      value: filesScanned.toLocaleString(),
      icon: FileText,
      color: "violet",
    },
    {
      title: "Findings Detected",
      value: findingsDetected.toLocaleString(),
      icon: ShieldAlert,
      color: "red",
    },
    {
      title: "Cross-file Correlations",
      value: correlationsIdentified.toLocaleString(),
      icon: Network,
      color: "cyan",
    },
    {
      title: "Completed Scans",
      value: totalScans.toLocaleString(),
      icon: ShieldCheck,
      color: "green",
    },
  ];

  return (
    <div className="app-shell">
      {/* SIDEBAR */}
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-symbol">
            <Shield size={25} />
            <span />
          </div>

          <div>
            <h1>
              TRACE<span>SHIELD</span>
            </h1>
            <p>AI SECURITY INTELLIGENCE</p>
          </div>

          <button
            className="mobile-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <nav className="navigation">
          {([
            ...navigation,
            ...(canViewAuditTrail
              ? [{ label: "Security Audit Trail", icon: ClipboardList }]
              : []),
            ...(user?.is_admin === true
              ? [{ label: "Administration", icon: Users }]
              : []),
          ]).map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.label}
                className={`nav-item ${
                  activePage === item.label ? "active" : ""
                }`}
                onClick={() => {
                  setActivePage(item.label);
                  setMenuOpen(false);
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>

                {item.label === "File Scanner" && (
                  <span className="nav-dot" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="system-card">
            <div className="system-heading">
              <span className="live-dot" />
              SYSTEM STATUS
              <span className="online-label">ONLINE</span>
            </div>

            <div className="system-line">
              <span>Detection engine</span>
              <span>Operational</span>
            </div>

            <div className="system-line">
              <span>Correlation engine</span>
              <span>Operational</span>
            </div>

            <div className="system-line">
              <span>Protection layer</span>
              <span>Active</span>
            </div>
          </div>

          <button
            className={`nav-item settings-item ${
              activePage === "Settings" ? "active" : ""
            }`}
            onClick={() => {
              setActivePage("Settings");
              setMenuOpen(false);
            }}
          >
            <Settings size={19} />
            <span>Settings</span>
          </button>

          <div className="profile">
            <div className="profile-avatar">{initials}</div>

            <div>
              <strong>{displayName}</strong>
              <span>{displayRole}</span>
            </div>

            <ChevronRight size={17} />
          </div>
        </div>
      </aside>

      {/* MOBILE OVERLAY */}
      {menuOpen && (
        <button
          className="mobile-overlay"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* MAIN CONTENT */}
      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={21} />
            </button>

            <div className="breadcrumb">
              <span>Workspace</span>
              <ChevronRight size={14} />
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="connection-status">
              <span className="live-dot" />
              ALL SYSTEMS NORMAL
            </div>

            <button
              className="icon-button"
              aria-label="Search"
              title="Search"
            >
              <Search size={19} />
            </button>

            <Notifications />

            <div className="top-avatar" title={displayName}>
              {initials}
            </div>

            <button
              className="text-button"
              onClick={onLogout}
              title="Sign out of TraceShield AI"
            >
              Sign out
            </button>
          </div>
        </header>

        <div className="dashboard">
          {/* OVERVIEW PAGE */}
          {activePage === "Overview" && (
            <>
              <motion.section
                className="welcome-section"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
              >
                <div>
                  <div className="eyebrow">
                    <span className="live-dot" />
                    CYBER INTELLIGENCE CENTER
                  </div>

                  <h2>
                    See the threats.
                    <br />
                    <span>Stop the exposure.</span>
                  </h2>

                  <p>
                    Your digital assets, continuously monitored.
                    Your sensitive data, protected.
                  </p>
                </div>

                <div
                  style={{
                    display: "flex",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    className="icon-button"
                    onClick={refreshDashboard}
                    disabled={loading}
                    title="Refresh dashboard data"
                    aria-label="Refresh dashboard data"
                  >
                    <RefreshCw
                      size={17}
                      className={loading ? "refresh-spinning" : ""}
                    />
                  </button>

                  <button
                    className="primary-button"
                    onClick={openScanner}
                  >
                    <Zap size={17} />
                    Initiate Scan
                    <ArrowUpRight size={17} />
                  </button>
                </div>
              </motion.section>

              {/* ERROR STATE */}
              {error && (
                <section
                  className="panel"
                  style={{
                    padding: "20px",
                    marginBottom: "22px",
                    borderColor: "rgba(255, 90, 90, 0.35)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <AlertCircle color="#ff7777" size={21} />

                    <div style={{ flex: 1 }}>
                      <strong>Dashboard data unavailable</strong>
                      <p
                        style={{
                          color: "#9999ad",
                          marginTop: "5px",
                        }}
                      >
                        {error}
                      </p>
                    </div>

                    <button
                      className="text-button"
                      onClick={refreshDashboard}
                    >
                      Retry
                    </button>
                  </div>
                </section>
              )}

              {/* STATISTICS */}
              <section className="stats-grid">
                {stats.map((stat, index) => {
                  const Icon = stat.icon;

                  return (
                    <motion.article
                      className="stat-card"
                      key={stat.title}
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.08 }}
                    >
                      <div className="stat-top">
                        <div className={`stat-icon ${stat.color}`}>
                          <Icon size={20} />
                        </div>

                        <span className="stat-change">
                          {loading ? "Loading" : "Live data"}
                        </span>
                      </div>

                      <p>{stat.title}</p>

                      <h3>
                        {loading ? "â€”" : stat.value}
                      </h3>

                      <div className="stat-footer">
                        {loading
                          ? "Retrieving database records"
                          : "From your accessible scan records"}
                      </div>
                    </motion.article>
                  );
                })}
              </section>

              {/* INTELLIGENCE AND RISK */}
              <section className="content-grid">
                <article className="panel exposure-panel">
                  <div className="panel-heading">
                    <div>
                      <div className="panel-kicker">
                        INTELLIGENCE NETWORK
                      </div>
                      <h3>Cross-artifact exposure</h3>
                    </div>

                    <span className="live-tag">
                      <span className="live-dot" />
                      DATABASE
                    </span>
                  </div>

                  <div
                    style={{
                      padding: "30px 12px",
                      textAlign: "center",
                    }}
                  >
                    <div
                      style={{
                        width: "66px",
                        height: "66px",
                        margin: "0 auto 18px",
                        borderRadius: "18px",
                        display: "grid",
                        placeItems: "center",
                        background: "rgba(120, 105, 220, 0.12)",
                        color: "#a99af5",
                      }}
                    >
                      <Network size={30} />
                    </div>

                    <h2
                      style={{
                        fontSize: "38px",
                        marginBottom: "8px",
                      }}
                    >
                      {loading ? "â€”" : correlationsIdentified}
                    </h2>

                    <p style={{ color: "#9999ad" }}>
                      Cross-artifact correlations identified
                    </p>

                    <p
                      style={{
                        color: "#77778b",
                        fontSize: "12px",
                        marginTop: "12px",
                        lineHeight: 1.6,
                      }}
                    >
                      Correlations are counted from persisted scan
                      evidence. Detailed relationship visualization
                      is available in the Correlation Map module.
                    </p>

                    <button
                      className="text-button"
                      style={{ marginTop: "18px" }}
                      onClick={() => setActivePage("Correlation Map")}
                    >
                      View Correlation Map
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                </article>

                {/* REAL RISK DISTRIBUTION */}
                <article className="panel threat-panel">
                  <div className="panel-heading">
                    <div>
                      <div className="panel-kicker">
                        RISK DISTRIBUTION
                      </div>
                      <h3>Scan risk intelligence</h3>
                    </div>

                    <Activity size={19} className="muted-icon" />
                  </div>

                  <div className="threat-score">
                    <div className="score-circle">
                      <div>
                        <strong>
                          {loading ? "â€”" : totalRiskScans}
                        </strong>
                        <span>SCANS</span>
                      </div>
                    </div>

                    <div className="score-description">
                      <strong>Completed scans</strong>
                      <span>Grouped by overall risk level</span>
                      <small>
                        <span className="live-dot" />
                        PostgreSQL records
                      </small>
                    </div>
                  </div>

                  <div className="risk-bars">
                    {riskLevels.map((risk) => {
                      const count =
                        riskDistribution[risk.key] || 0;

                      const percentage =
                        totalRiskScans > 0
                          ? (count / totalRiskScans) * 100
                          : 0;

                      return (
                        <div className="risk-row" key={risk.key}>
                          <span>{risk.label}</span>

                          <div>
                            <i
                              className={risk.colorClass}
                              style={{
                                width: `${percentage}%`,
                              }}
                            />
                          </div>

                          <strong>
                            {loading ? "â€”" : count}
                          </strong>
                        </div>
                      );
                    })}
                  </div>

                  {!loading && totalRiskScans === 0 && (
                    <p
                      style={{
                        color: "#88889b",
                        fontSize: "12px",
                        marginTop: "14px",
                      }}
                    >
                      No completed scans available yet.
                    </p>
                  )}
                </article>
              </section>

              {/* RECENT SCANS */}
              <section className="panel activity-panel">
                <div className="panel-heading">
                  <div>
                    <div className="panel-kicker">
                      SECURITY OPERATIONS
                    </div>
                    <h3>Recent scan activity</h3>
                  </div>

                  <button
                    className="text-button"
                    onClick={refreshDashboard}
                    disabled={loading}
                  >
                    Refresh
                    <RefreshCw size={15} />
                  </button>
                </div>

                <div className="activity-table">
                  <div className="table-header">
                    <span>SCAN</span>
                    <span>FILES</span>
                    <span>FINDINGS</span>
                    <span>RISK LEVEL</span>
                  </div>

                  {loading && (
                    <div
                      style={{
                        padding: "30px 15px",
                        textAlign: "center",
                        color: "#9999ad",
                      }}
                    >
                      Loading recent scans...
                    </div>
                  )}

                  {!loading &&
                    !error &&
                    recentScans.length === 0 && (
                      <div
                        style={{
                          padding: "32px 15px",
                          textAlign: "center",
                        }}
                      >
                        <Clock3
                          size={25}
                          color="#85859b"
                        />

                        <p
                          style={{
                            color: "#d0d0dc",
                            marginTop: "12px",
                          }}
                        >
                          No scans recorded yet.
                        </p>

                        <p
                          style={{
                            color: "#85859b",
                            fontSize: "12px",
                            marginTop: "6px",
                          }}
                        >
                          Upload files to start building your
                          security activity history.
                        </p>

                        <button
                          className="text-button"
                          style={{ marginTop: "15px" }}
                          onClick={openScanner}
                        >
                          Open File Scanner
                          <ArrowUpRight size={15} />
                        </button>
                      </div>
                    )}

                  {!loading &&
                    recentScans.map((scan) => (
                      <div
                        className="table-row"
                        key={scan.scan_id}
                      >
                        <div className="file-name">
                          <FileText size={17} />
                          <div>
                            <strong>Scan #{scan.scan_id}</strong>
                            <span
                              style={{
                                display: "block",
                                fontSize: "11px",
                                color: "#85859b",
                                marginTop: "4px",
                              }}
                            >
                              {formatDate(scan.created_at)}
                            </span>
                          </div>
                        </div>

                        <span className="detection-type">
                          {scan.total_files}
                        </span>

                        <span className="detection-type">
                          {scan.detections_count}
                        </span>

                        <span
                          className={`risk-badge ${getRiskClass(
                            scan.risk_level
                          )}`}
                        >
                          {scan.risk_level || "LOW"}
                        </span>
                      </div>
                    ))}
                </div>
              </section>

              {/* SCAN CALL TO ACTION */}
              <section className="scan-banner">
                <div className="scan-banner-icon">
                  <ShieldCheck size={25} />
                </div>

                <div>
                  <strong>
                    Your protection layer is ready.
                  </strong>

                  <p>
                    Upload multiple artifacts to discover hidden
                    cross-file privacy exposures.
                  </p>
                </div>

                <button onClick={openScanner}>
                  Scan artifacts
                  <ChevronRight size={17} />
                </button>
              </section>

              <footer className="footer">
                <span>
                  TRACESHIELD AI <i /> CYBER INTELLIGENCE PLATFORM
                </span>
                <span>
                  SECURE BY DESIGN Â· BUILT FOR PROTECTION
                </span>
              </footer>
            </>
          )}

          {/* FILE SCANNER PAGE */}
          {activePage === "File Scanner" && <FileScanner />}

          {/* SCAN HISTORY PAGE */}
          {activePage === "Scan History" && <ScanHistory />}

          {/* CORRELATION MAP PAGE */}
          {activePage === "Correlation Map" && <CorrelationMap />}

          {/* REPORTS PAGE */}
          {activePage === "Reports" && <Reports />}

          {activePage === "Security Audit Trail" && canViewAuditTrail && (
            <AuditTrail user={user} />
          )}

          {activePage === "Administration" && user?.is_admin === true && (
            <AdminPanel user={user} />
          )}

          {/* SETTINGS PAGE */}
          {activePage === "Settings" && (
            <SettingsPage
              user={user}
              onUserUpdated={onUserUpdated}
              onLogout={onLogout}
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default Dashboard;
