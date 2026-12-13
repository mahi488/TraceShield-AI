
import { useState } from "react";
import {
  UserRound,
  ShieldCheck,
  LockKeyhole,
  Building2,
  Mail,
  Phone,
  CalendarDays,
  BriefcaseBusiness,
  Save,
  Eye,
  EyeOff,
  LogOut,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import {
  updateAccountProfile,
  changeAccountPassword,
  clearToken,
} from "../services/auth";

import "./Settings.css";

export default function SettingsPage({
  user,
  onUserUpdated,
  onLogout,
}) {
  const [profile, setProfile] = useState({
    full_name: user?.full_name || "",
    age: user?.age ?? "",
    phone: user?.phone || "",
  });

  const [password, setPassword] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [profileMessage, setProfileMessage] = useState(null);
  const [passwordMessage, setPasswordMessage] = useState(null);

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleProfileChange = (event) => {
    const { name, value } = event.target;

    setProfile((current) => ({
      ...current,
      [name]: value,
    }));

    setProfileMessage(null);
  };

  const handlePasswordChange = (event) => {
    const { name, value } = event.target;

    setPassword((current) => ({
      ...current,
      [name]: value,
    }));

    setPasswordMessage(null);
  };

  const saveProfile = async (event) => {
    event.preventDefault();

    if (profile.full_name.trim().length < 2) {
      setProfileMessage({
        type: "error",
        text: "Please enter a valid full name.",
      });
      return;
    }

    if (
      profile.age !== "" &&
      (
        !Number.isInteger(Number(profile.age)) ||
        Number(profile.age) < 18 ||
        Number(profile.age) > 100
      )
    ) {
      setProfileMessage({
        type: "error",
        text: "Age must be between 18 and 100.",
      });
      return;
    }

    if (
      profile.phone.trim() &&
      profile.phone.trim().length < 7
    ) {
      setProfileMessage({
        type: "error",
        text: "Please enter a valid contact number.",
      });
      return;
    }

    setSavingProfile(true);
    setProfileMessage(null);

    try {
      const updatedUser = await updateAccountProfile({
        full_name: profile.full_name.trim(),
        age: profile.age === "" ? null : Number(profile.age),
        phone: profile.phone.trim() || null,
      });

      onUserUpdated?.(updatedUser);

      setProfileMessage({
        type: "success",
        text: "Your profile has been updated successfully.",
      });
    } catch (error) {
      setProfileMessage({
        type: "error",
        text:
          error.response?.data?.detail ||
          "Unable to update your profile. Please try again.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();

    if (!password.current_password) {
      setPasswordMessage({
        type: "error",
        text: "Enter your current password.",
      });
      return;
    }

    if (password.new_password.length < 12) {
      setPasswordMessage({
        type: "error",
        text: "Your new password must contain at least 12 characters.",
      });
      return;
    }

    if (password.new_password.length > 128) {
      setPasswordMessage({
        type: "error",
        text: "Your new password cannot exceed 128 characters.",
      });
      return;
    }

    if (password.new_password !== password.confirm_password) {
      setPasswordMessage({
        type: "error",
        text: "The new passwords do not match.",
      });
      return;
    }

    setSavingPassword(true);
    setPasswordMessage(null);

    try {
      await changeAccountPassword({
        current_password: password.current_password,
        new_password: password.new_password,
      });

      setPassword({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });

      setPasswordMessage({
        type: "success",
        text: "Password changed. Signing you out for security.",
      });

      // The backend has revoked this session's token.
      // Clear it before invoking the application logout handler.
      clearToken();

      onLogout?.();
    } catch (error) {
      setPasswordMessage({
        type: "error",
        text:
          error.response?.data?.detail ||
          "Unable to change your password. Please try again.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const displayName =
    user?.full_name?.trim() ||
    user?.email ||
    "TraceShield User";

  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <section className="settings-page">
      <header className="settings-heading">
        <div>
          <p className="settings-eyebrow">
            WORKSPACE CONFIGURATION
          </p>

          <h1>Settings</h1>

          <p className="settings-description">
            Manage your personal information and account security.
          </p>
        </div>

        <div className="settings-heading-icon">
          <ShieldCheck size={24} />
        </div>
      </header>

      <div className="settings-layout">
        <aside className="settings-sidebar">
          <div className="settings-user-summary">
            <div className="settings-avatar">
              {initials}
            </div>

            <div className="settings-user-text">
              <strong>{displayName}</strong>
              <span>{user?.role || "Employee"}</span>
            </div>
          </div>

          <div className="settings-side-divider" />

          <div className="settings-side-link active">
            <UserRound size={17} />
            <span>Account profile</span>
          </div>

          <div className="settings-side-link">
            <LockKeyhole size={17} />
            <span>Security</span>
          </div>

          <div className="settings-side-note">
            <ShieldCheck size={16} />
            <p>
              Your account information is protected by
              authenticated workspace access.
            </p>
          </div>
        </aside>

        <div className="settings-content">
          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-section-icon">
                <UserRound size={19} />
              </div>

              <div>
                <h2>Personal information</h2>
                <p>
                  Update the personal details associated with your account.
                </p>
              </div>
            </div>

            <form onSubmit={saveProfile}>
              <div className="settings-form-grid">
                <div className="settings-field full-width">
                  <label htmlFor="settings-name">
                    Full name
                  </label>

                  <div className="settings-input-wrap">
                    <UserRound size={17} />

                    <input
                      id="settings-name"
                      name="full_name"
                      type="text"
                      value={profile.full_name}
                      onChange={handleProfileChange}
                      placeholder="Your full name"
                      minLength={2}
                      maxLength={150}
                      required
                    />
                  </div>
                </div>

                <div className="settings-field">
                  <label htmlFor="settings-age">
                    Age
                  </label>

                  <div className="settings-input-wrap">
                    <CalendarDays size={17} />

                    <input
                      id="settings-age"
                      name="age"
                      type="number"
                      value={profile.age}
                      onChange={handleProfileChange}
                      min={18}
                      max={100}
                      placeholder="Your age"
                    />
                  </div>
                </div>

                <div className="settings-field">
                  <label htmlFor="settings-phone">
                    Phone number
                  </label>

                  <div className="settings-input-wrap">
                    <Phone size={17} />

                    <input
                      id="settings-phone"
                      name="phone"
                      type="tel"
                      value={profile.phone}
                      onChange={handleProfileChange}
                      maxLength={30}
                      placeholder="Contact number"
                    />
                  </div>
                </div>
              </div>

              {profileMessage && (
                <div
                  className={`settings-message ${profileMessage.type}`}
                  role="status"
                >
                  {profileMessage.type === "success" ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <AlertCircle size={17} />
                  )}

                  <span>{profileMessage.text}</span>
                </div>
              )}

              <div className="settings-form-footer">
                <span>Changes are saved to your account.</span>

                <button
                  className="settings-primary-button"
                  type="submit"
                  disabled={savingProfile}
                >
                  <Save size={16} />

                  {savingProfile ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-section-icon">
                <Building2 size={19} />
              </div>

              <div>
                <h2>Workspace account</h2>
                <p>
                  Your account identity and assigned workspace role.
                </p>
              </div>
            </div>

            <div className="settings-account-list">
              <div className="settings-account-row">
                <div className="settings-account-label">
                  <Mail size={17} />
                  <span>Email address</span>
                </div>

                <strong>{user?.email || "Not available"}</strong>
              </div>

              <div className="settings-account-row">
                <div className="settings-account-label">
                  <BriefcaseBusiness size={17} />
                  <span>Workspace role</span>
                </div>

                <strong>{user?.role || "Employee"}</strong>
              </div>

              <div className="settings-account-row">
                <div className="settings-account-label">
                  <Building2 size={17} />
                  <span>Company ID</span>
                </div>

                <strong>
                  {user?.company_id ?? "Not assigned"}
                </strong>
              </div>
            </div>

            <p className="settings-account-note">
              Email, organization assignment, and workspace permissions
              are managed by your organization's account administration.
            </p>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-section-icon">
                <LockKeyhole size={19} />
              </div>

              <div>
                <h2>Password and security</h2>
                <p>
                  Change your password to protect your account.
                </p>
              </div>
            </div>

            <form onSubmit={savePassword}>
              <div className="settings-password-fields">
                <div className="settings-field">
                  <label htmlFor="current-password">
                    Current password
                  </label>

                  <div className="settings-input-wrap">
                    <LockKeyhole size={17} />

                    <input
                      id="current-password"
                      type={showCurrentPassword ? "text" : "password"}
                      name="current_password"
                      value={password.current_password}
                      onChange={handlePasswordChange}
                      autoComplete="current-password"
                      required
                    />

                    <button
                      type="button"
                      className="settings-password-toggle"
                      onClick={() =>
                        setShowCurrentPassword((value) => !value)
                      }
                      aria-label={
                        showCurrentPassword
                          ? "Hide current password"
                          : "Show current password"
                      }
                    >
                      {showCurrentPassword ? (
                        <EyeOff size={17} />
                      ) : (
                        <Eye size={17} />
                      )}
                    </button>
                  </div>
                </div>

                <div className="settings-field">
                  <label htmlFor="new-password">
                    New password
                  </label>

                  <div className="settings-input-wrap">
                    <LockKeyhole size={17} />

                    <input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      name="new_password"
                      value={password.new_password}
                      onChange={handlePasswordChange}
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                    />

                    <button
                      type="button"
                      className="settings-password-toggle"
                      onClick={() =>
                        setShowNewPassword((value) => !value)
                      }
                      aria-label={
                        showNewPassword
                          ? "Hide new password"
                          : "Show new password"
                      }
                    >
                      {showNewPassword ? (
                        <EyeOff size={17} />
                      ) : (
                        <Eye size={17} />
                      )}
                    </button>
                  </div>

                  <span className="settings-field-hint">
                    Use at least 12 characters.
                  </span>
                </div>

                <div className="settings-field">
                  <label htmlFor="confirm-password">
                    Confirm new password
                  </label>

                  <div className="settings-input-wrap">
                    <LockKeyhole size={17} />

                    <input
                      id="confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      name="confirm_password"
                      value={password.confirm_password}
                      onChange={handlePasswordChange}
                      autoComplete="new-password"
                      maxLength={128}
                      required
                    />

                    <button
                      type="button"
                      className="settings-password-toggle"
                      onClick={() =>
                        setShowConfirmPassword((value) => !value)
                      }
                      aria-label={
                        showConfirmPassword
                          ? "Hide confirmation password"
                          : "Show confirmation password"
                      }
                    >
                      {showConfirmPassword ? (
                        <EyeOff size={17} />
                      ) : (
                        <Eye size={17} />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {passwordMessage && (
                <div
                  className={`settings-message ${passwordMessage.type}`}
                  role="status"
                >
                  {passwordMessage.type === "success" ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <AlertCircle size={17} />
                  )}

                  <span>{passwordMessage.text}</span>
                </div>
              )}

              <div className="settings-security-note">
                <ShieldCheck size={17} />

                <p>
                  Changing your password ends your current session.
                  You will need to sign in again.
                </p>
              </div>

              <div className="settings-form-footer">
                <span>Password changes require verification.</span>

                <button
                  className="settings-primary-button"
                  type="submit"
                  disabled={savingPassword}
                >
                  <LockKeyhole size={16} />

                  {savingPassword
                    ? "Updating..."
                    : "Update password"}
                </button>
              </div>
            </form>
          </section>

          <section className="settings-danger-card">
            <div>
              <h2>Sign out</h2>

              <p>
                End your current TraceShield AI session on this device.
              </p>
            </div>

            <button
              type="button"
              className="settings-logout-button"
              onClick={onLogout}
            >
              <LogOut size={16} />
              Sign out
            </button>
          </section>
        </div>
      </div>
    </section>
  );
}
