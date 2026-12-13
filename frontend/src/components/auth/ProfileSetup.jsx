import { useState } from "react";
import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  ShieldCheck,
  UserRound,
  Phone,
  CalendarDays,
  AlertCircle,
} from "lucide-react";
import { updateProfile } from "../../services/auth";

const INITIAL_FORM = {
  full_name: "",
  age: "",
  phone: "",
  role: "Employee",
};

export default function ProfileSetup({ onComplete }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));

    if (error) setError("");
  };

  const validateForm = () => {
    if (form.full_name.trim().length < 2) {
      return "Please enter your full name.";
    }

    if (
      form.age !== "" &&
      (!Number.isInteger(Number(form.age)) ||
        Number(form.age) < 18 ||
        Number(form.age) > 100)
    ) {
      return "Please enter an age between 18 and 100.";
    }

    if (form.phone.trim() && form.phone.trim().length < 7) {
      return "Please enter a valid contact number.";
    }

    return "";
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      return;
    }

    setError("");
    setLoading(true);

    try {
      const payload = {
        full_name: form.full_name.trim(),
        age: form.age === "" ? null : Number(form.age),
        phone: form.phone.trim() || null,
        role: form.role,
      };

      const updatedUser = await updateProfile(payload);
      onComplete(updatedUser);
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          "Unable to save your profile. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page profile-onboarding">
      <section className="profile-setup-panel">
        <div className="profile-setup-container">
          <header className="profile-setup-header">
            <div className="profile-setup-brand">
              <div className="profile-brand-mark">
                <ShieldCheck size={21} strokeWidth={2.1} />
              </div>

              <span>TraceShield <strong>AI</strong></span>
            </div>

            <div className="profile-step-indicator">
              <span>ACCOUNT SETUP</span>
              <span className="profile-step-number">01 / 01</span>
            </div>
          </header>

          <div className="profile-setup-content">
            <div className="profile-welcome-icon">
              <UserRound size={23} />
            </div>

            <p className="profile-eyebrow">YOUR WORKSPACE STARTS HERE</p>

            <h1>Let's set up your profile.</h1>

            <p className="profile-description">
              A few details help us personalize your security workspace
              and identify your role within the organization.
            </p>

            <div className="profile-progress">
              <div className="profile-progress-track">
                <div className="profile-progress-fill" />
              </div>
              <span>Profile information</span>
            </div>

            <form
              onSubmit={handleSubmit}
              className="profile-setup-form"
              noValidate
            >
              <div className="profile-field">
                <label htmlFor="profile-name">Full name</label>

                <div className="profile-input-wrap">
                  <UserRound size={17} />
                  <input
                    id="profile-name"
                    name="full_name"
                    type="text"
                    value={form.full_name}
                    onChange={handleChange}
                    placeholder="Enter your full name"
                    minLength={2}
                    maxLength={150}
                    autoComplete="name"
                    required
                  />
                </div>
              </div>

              <div className="profile-form-row">
                <div className="profile-field">
                  <label htmlFor="profile-age">
                    Age <span className="profile-optional">Optional</span>
                  </label>

                  <div className="profile-input-wrap">
                    <CalendarDays size={17} />
                    <input
                      id="profile-age"
                      name="age"
                      type="number"
                      value={form.age}
                      onChange={handleChange}
                      placeholder="Your age"
                      min={18}
                      max={100}
                    />
                  </div>
                </div>

                <div className="profile-field">
                  <label htmlFor="profile-phone">
                    Phone number{" "}
                    <span className="profile-optional">Optional</span>
                  </label>

                  <div className="profile-input-wrap">
                    <Phone size={17} />
                    <input
                      id="profile-phone"
                      name="phone"
                      type="tel"
                      value={form.phone}
                      onChange={handleChange}
                      placeholder="Contact number"
                      maxLength={30}
                      autoComplete="tel"
                    />
                  </div>
                </div>
              </div>

              <div className="profile-field">
                <label htmlFor="profile-role">Your workspace role</label>

                <div className="profile-input-wrap profile-select-wrap">
                  <BriefcaseBusiness size={17} />

                  <select
                    id="profile-role"
                    name="role"
                    value={form.role}
                    onChange={handleChange}
                  >
                    <option value="Employee">Employee</option>
                    <option value="Security Analyst">Security Analyst</option>
                    <option value="Security Manager">Security Manager</option>
                  </select>
                </div>

                <p className="profile-field-hint">
                  This helps us understand your responsibilities in the
                  workspace.
                </p>
              </div>

              {error && (
                <div className="profile-error-message" role="alert">
                  <AlertCircle size={17} />
                  <span>{error}</span>
                </div>
              )}

              <button
                className="profile-continue-button"
                type="submit"
                disabled={loading}
              >
                <span>
                  {loading ? "Saving your profile..." : "Continue to workspace"}
                </span>

                {!loading && <ArrowRight size={18} />}
              </button>
            </form>

            <div className="profile-privacy-note">
              <CheckCircle2 size={17} />
              <p>
                Your organization is assigned through your approved work
                email. Your profile information stays within your workspace.
              </p>
            </div>
          </div>

          <footer className="profile-setup-footer">
            <span>TraceShield AI</span>
            <span>Privacy-first security operations</span>
          </footer>
        </div>
      </section>
    </main>
  );
}