
import { useState } from "react";
import {
  ShieldCheck,
  Eye,
  EyeOff,
  LockKeyhole,
  FileSearch,
  Network,
  ScanSearch,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import { loginUser, registerUser } from "../../services/auth";
import "./AuthPage.css";

export default function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError("");
    setMessage("");
    setPassword("");
    setShowPassword(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");
    setMessage("");

    if (!email.trim()) {
      setError("Please enter your work email address.");
      return;
    }

    if (password.length < (mode === "register" ? 12 : 1)) {
      setError(
        mode === "register"
          ? "Password must contain at least 12 characters."
          : "Please enter your password."
      );
      return;
    }

    setLoading(true);

    try {
      if (mode === "register") {
        await registerUser(email.trim(), password);

        setMode("login");
        setPassword("");
        setShowPassword(false);
        setMessage(
          "Your registration was successful. You can now sign in."
        );
      } else {
        const result = await loginUser(email.trim(), password);
        await onAuthenticated(result);
      }
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          "We couldn't complete your request. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      {/* LEFT: PRODUCT IDENTITY */}

      <section className="auth-brand-panel">
        <div className="auth-brand">
          <div className="auth-brand-mark">
            <ShieldCheck size={23} strokeWidth={2.1} />
            <span className="auth-brand-mark-dot" />
          </div>

          <div className="auth-brand-name">
            <strong>TraceShield</strong>
            <span>AI</span>
          </div>
        </div>

        <div className="auth-brand-content">
          <div className="auth-overline">
            <span className="auth-overline-line" />
            PRIVACY INTELLIGENCE PLATFORM
          </div>

          <h1>
            Your data.
            <br />
            <span>Your control.</span>
          </h1>

          <p className="auth-brand-description">
            Sensitive information can hide across files, systems
            and digital records. TraceShield helps identify those
            exposures and understand how they connect.
          </p>

          {/* PRODUCT VISUAL */}

          <div className="auth-visual">
            <div className="auth-visual-top">
              <div>
                <span className="auth-visual-label">
                  PLATFORM OVERVIEW
                </span>
                <strong>Cross-artifact intelligence</strong>
              </div>

              <span className="auth-visual-indicator">
                <i />
                SECURITY LAYER
              </span>
            </div>

            <div className="auth-visual-map">
              <div className="auth-map-grid" />

              <svg
                className="auth-map-lines"
                viewBox="0 0 480 176"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M240 88 L75 35" />
                <path d="M240 88 L405 35" />
                <path d="M240 88 L70 145" />
                <path d="M240 88 L410 145" />
                <path d="M75 35 L70 145" />
                <path d="M405 35 L410 145" />
              </svg>

              <div className="auth-map-center">
                <ShieldCheck size={25} />
                <span>TRACE AI</span>
              </div>

              <div className="auth-map-node auth-node-one">
                <FileSearch size={13} />
                PDF
              </div>

              <div className="auth-map-node auth-node-two">
                <LockKeyhole size={13} />
                JSON
              </div>

              <div className="auth-map-node auth-node-three">
                <ScanSearch size={13} />
                CSV
              </div>

              <div className="auth-map-node auth-node-four">
                <Network size={13} />
                LOG
              </div>
            </div>

            <div className="auth-visual-footer">
              <span>
                <i className="auth-legend-teal" />
                Detection
              </span>
              <span>
                <i className="auth-legend-blue" />
                Correlation
              </span>
              <span>
                <i className="auth-legend-muted" />
                Protection
              </span>
            </div>
          </div>

          <div className="auth-feature-row">
            <div>
              <CheckCircle2 size={14} />
              Privacy detection
            </div>

            <div>
              <CheckCircle2 size={14} />
              Risk analysis
            </div>

            <div>
              <CheckCircle2 size={14} />
              Secure access
            </div>
          </div>
        </div>

        <div className="auth-brand-footer">
          <span>TRACESHIELD AI</span>
          <span className="auth-footer-separator">•</span>
          <span>TRACE. DETECT. PROTECT.</span>
        </div>
      </section>

      {/* RIGHT: LOGIN / REGISTRATION */}

      <section className="auth-form-panel">
        <div className="auth-form-container">
          <div className="auth-mobile-brand">
            <div className="auth-brand-mark">
              <ShieldCheck size={23} />
            </div>

            <div className="auth-brand-name">
              <strong>TraceShield</strong>
              <span>AI</span>
            </div>
          </div>

          <div className="auth-form-heading">
            <div className="auth-overline">
              <span className="auth-overline-line" />
              WELCOME TO TRACESHIELD
            </div>

            <h2>
              {mode === "login"
                ? "Good to see you."
                : "Create your account."}
            </h2>

            <p className="auth-subtitle">
              {mode === "login"
                ? "Sign in to continue to your security workspace."
                : "Register using an email address approved by your organization."}
            </p>
          </div>

          <div className="auth-tabs">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => switchMode("login")}
              disabled={loading}
            >
              Sign in
            </button>

            <button
              type="button"
              className={mode === "register" ? "active" : ""}
              onClick={() => switchMode("register")}
              disabled={loading}
            >
              Create account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-field">
              <div className="auth-label-row">
                <label htmlFor="auth-email">Work email</label>
                <span className="auth-field-hint">
                  Company email
                </span>
              </div>

              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={loading}
                required
              />
            </div>

            <div className="auth-field">
              <div className="auth-label-row">
                <label htmlFor="auth-password">Password</label>

                <span className="auth-field-hint">
                  {mode === "register" ? "12+ characters" : "Your account password"}
                </span>
              </div>

              <div className="auth-password-wrap">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    mode === "login"
                      ? "current-password"
                      : "new-password"
                  }
                  placeholder={
                    mode === "register"
                      ? "Create a strong password"
                      : "Enter your password"
                  }
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={loading}
                  minLength={mode === "register" ? 12 : 1}
                  required
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                  disabled={loading}
                >
                  {showPassword ? (
                    <EyeOff size={17} />
                  ) : (
                    <Eye size={17} />
                  )}
                </button>
              </div>

              {mode === "register" && (
                <span className="auth-password-help">
                  Use at least 12 characters for your password.
                </span>
              )}
            </div>

            {error && (
              <div className="auth-message error" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {message && (
              <div className="auth-message success" role="status">
                <CheckCircle2 size={16} />
                <span>{message}</span>
              </div>
            )}

            <button
              className="auth-submit"
              type="submit"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="auth-spinner" />
                  Please wait...
                </>
              ) : (
                <>
                  {mode === "login" ? "Sign in securely" : "Create account"}
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          {mode === "register" && (
            <div className="auth-registration-note">
              <LockKeyhole size={16} />
              <p>
                Registration is restricted to email addresses
                approved by your organization.
              </p>
            </div>
          )}

          <div className="auth-divider">
            <span />
            <small>SECURE WORKSPACE ACCESS</small>
            <span />
          </div>

          <div className="auth-security-note">
            <LockKeyhole size={14} />
            Protected with JWT authentication
          </div>

          <p className="auth-copyright">
            © {new Date().getFullYear()} TraceShield AI
          </p>
        </div>
      </section>
    </main>
  );
}
