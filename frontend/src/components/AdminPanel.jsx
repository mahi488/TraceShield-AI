
import { useCallback, useEffect, useState } from "react";
import {
  ShieldCheck,
  Users,
  Mail,
  Search,
  RefreshCw,
  UserCheck,
  UserX,
  Plus,
  Ban,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Building2,
  Shield,
} from "lucide-react";

import {
  getAdminUsers,
  updateAdminUser,
  getApprovedEmails,
  addApprovedEmail,
  revokeApprovedEmail,
} from "../services/admin";

import "./AdminPanel.css";

const PAGE_SIZE = 10;

const ROLES = [
  "Employee",
  "Security Analyst",
  "Security Manager",
];

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getErrorMessage(error) {
  const detail = error?.response?.data?.detail;

  if (typeof detail === "string") return detail;

  if (Array.isArray(detail)) {
    return detail
      .map((item) => item.msg || String(item))
      .join("; ");
  }

  return (
    detail?.message ||
    error?.message ||
    "Something went wrong. Please try again."
  );
}

function Pagination({ pagination, onPageChange }) {
  const page = pagination?.page || 1;
  const totalPages = pagination?.total_pages || 1;
  const total = pagination?.total || 0;

  return (
    <div className="admin-pagination">
      <span>
        Showing page {page} of {totalPages} · {total} records
      </span>

      <div className="admin-pagination-actions">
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

export default function AdminPanel({ user }) {
  const [activeTab, setActiveTab] = useState("users");

  const [users, setUsers] = useState([]);
  const [userPagination, setUserPagination] = useState({});
  const [userSearch, setUserSearch] = useState("");
  const [userRole, setUserRole] = useState("");
  const [userStatus, setUserStatus] = useState("");
  const [userPage, setUserPage] = useState(1);

  const [emails, setEmails] = useState([]);
  const [emailPagination, setEmailPagination] = useState({});
  const [emailSearch, setEmailSearch] = useState("");
  const [emailStatus, setEmailStatus] = useState("");
  const [emailPage, setEmailPage] = useState(1);
  const [newEmail, setNewEmail] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const isAdministrator = user?.is_admin === true;

  const loadUsers = useCallback(async () => {
    const params = {
      page: userPage,
      page_size: PAGE_SIZE,
    };

    if (userSearch.trim()) params.search = userSearch.trim();
    if (userRole) params.role = userRole;
    if (userStatus !== "") {
      params.is_active = userStatus === "active";
    }

    const result = await getAdminUsers(params);

    setUsers(Array.isArray(result.items) ? result.items : []);
    setUserPagination(result.pagination || {});
  }, [userPage, userSearch, userRole, userStatus]);

  const loadEmails = useCallback(async () => {
    const params = {
      page: emailPage,
      page_size: PAGE_SIZE,
    };

    if (emailSearch.trim()) params.search = emailSearch.trim();
    if (emailStatus !== "") {
      params.is_active = emailStatus === "active";
    }

    const result = await getApprovedEmails(params);

    setEmails(Array.isArray(result.items) ? result.items : []);
    setEmailPagination(result.pagination || {});
  }, [emailPage, emailSearch, emailStatus]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      await Promise.all([loadUsers(), loadEmails()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [loadUsers, loadEmails]);

  useEffect(() => {
    if (isAdministrator) {
      loadData();
    } else {
      setLoading(false);
      setError("Administrator access is required.");
    }
  }, [isAdministrator, loadData]);

  const clearMessages = () => {
    setError("");
    setSuccess("");
  };

  const handleUserUpdate = async (target, payload) => {
    const action = payload.is_active === false
      ? "deactivate"
      : payload.is_active === true
        ? "activate"
        : "change this user's role";

    if (
      payload.is_active === false &&
      !window.confirm(
        `Are you sure you want to deactivate ${target.email}?`
      )
    ) {
      return;
    }

    clearMessages();
    setSaving(true);

    try {
      const result = await updateAdminUser(target.id, payload);

      setSuccess(result.message || "User updated successfully.");
      await loadUsers();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const handleAddEmail = async (event) => {
    event.preventDefault();

    const email = newEmail.trim().toLowerCase();

    if (!email) {
      setError("Enter an email address.");
      return;
    }

    clearMessages();
    setSaving(true);

    try {
      const result = await addApprovedEmail(email);

      setSuccess(result.message || "Email approved successfully.");
      setNewEmail("");
      setEmailPage(1);
      await loadEmails();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeEmail = async (item) => {
    if (
      !window.confirm(
        `Revoke registration approval for ${item.email}?`
      )
    ) {
      return;
    }

    clearMessages();
    setSaving(true);

    try {
      const result = await revokeApprovedEmail(item.id);

      setSuccess(
        result.message || "Email approval revoked successfully."
      );

      await loadEmails();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const changeUserPage = (page) => {
    setUserPage(page);
  };

  const changeEmailPage = (page) => {
    setEmailPage(page);
  };

  if (!isAdministrator) {
    return (
      <main className="admin-page">
        <div className="admin-message admin-error">
          <AlertCircle size={18} />
          Administrator access is required to open this page.
        </div>
      </main>
    );
  }

  const activeUsers = users.filter((item) => item.is_active).length;
  const inactiveUsers = users.length - activeUsers;
  const activeEmails = emails.filter((item) => item.is_active).length;

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <div className="admin-eyebrow">
            <ShieldCheck size={15} />
            ORGANIZATION CONTROL CENTER
          </div>

          <h1>Administration</h1>

          <p>
            Manage organization accounts, security roles, and
            registration access.
          </p>
        </div>

        <button
          type="button"
          className="admin-refresh"
          onClick={loadData}
          disabled={loading || saving}
        >
          <RefreshCw
            size={16}
            className={loading ? "admin-spin" : ""}
          />
          Refresh
        </button>
      </header>

      <section className="admin-stats">
        <article className="admin-stat">
          <div className="admin-stat-icon">
            <Users size={19} />
          </div>
          <div>
            <span>Users on this page</span>
            <strong>{users.length}</strong>
          </div>
        </article>

        <article className="admin-stat">
          <div className="admin-stat-icon">
            <UserCheck size={19} />
          </div>
          <div>
            <span>Active users on this page</span>
            <strong>{activeUsers}</strong>
          </div>
        </article>

        <article className="admin-stat">
          <div className="admin-stat-icon">
            <UserX size={19} />
          </div>
          <div>
            <span>Inactive users on this page</span>
            <strong>{inactiveUsers}</strong>
          </div>
        </article>

        <article className="admin-stat">
          <div className="admin-stat-icon">
            <Mail size={19} />
          </div>
          <div>
            <span>Active approvals on this page</span>
            <strong>{activeEmails}</strong>
          </div>
        </article>
      </section>

      <div className="admin-tabs">
        <button
          type="button"
          className={activeTab === "users" ? "active" : ""}
          onClick={() => {
            setActiveTab("users");
            clearMessages();
          }}
        >
          <Users size={17} />
          User Management
        </button>

        <button
          type="button"
          className={activeTab === "emails" ? "active" : ""}
          onClick={() => {
            setActiveTab("emails");
            clearMessages();
          }}
        >
          <Mail size={17} />
          Approved Emails
        </button>
      </div>

      {error && (
        <div className="admin-message admin-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="admin-message admin-success" role="status">
          <CheckCircle2 size={17} />
          <span>{success}</span>
        </div>
      )}

      {activeTab === "users" && (
        <section className="admin-section">
          <div className="admin-section-heading">
            <div>
              <h2>Organization users</h2>
              <p>
                Review accounts and assign permitted security roles.
              </p>
            </div>
            <span className="admin-count">
              {userPagination.total || 0} users
            </span>
          </div>

          <div className="admin-filters">
            <label className="admin-search">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search name or email..."
                value={userSearch}
                onChange={(event) => {
                  setUserSearch(event.target.value);
                  setUserPage(1);
                }}
              />
            </label>

            <select
              value={userRole}
              onChange={(event) => {
                setUserRole(event.target.value);
                setUserPage(1);
              }}
              aria-label="Filter by role"
            >
              <option value="">All roles</option>
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
              <option value="Administrator">Administrator</option>
            </select>

            <select
              value={userStatus}
              onChange={(event) => {
                setUserStatus(event.target.value);
                setUserPage(1);
              }}
              aria-label="Filter by account status"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          {loading ? (
            <div className="admin-empty">
              <RefreshCw size={22} className="admin-spin" />
              <p>Loading organization users...</p>
            </div>
          ) : users.length === 0 ? (
            <div className="admin-empty">
              <Users size={25} />
              <h3>No users found</h3>
              <p>Try changing your search or filters.</p>
            </div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th>Last login</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {users.map((item) => {
                    const isSelf = item.id === user?.id;
                    const isAdminAccount = item.is_admin === true;

                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="admin-user-cell">
                            <div className="admin-avatar">
                              {(item.full_name || item.email || "U")
                                .charAt(0)
                                .toUpperCase()}
                            </div>
                            <div>
                              <strong>
                                {item.full_name || "Profile incomplete"}
                              </strong>
                              <span>{item.email}</span>
                              {isSelf && (
                                <small>Current account</small>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>
                          {isAdminAccount ? (
                            <span className="admin-role admin-role-protected">
                              <Shield size={13} />
                              Administrator
                            </span>
                          ) : (
                            <select
                              className="admin-role-select"
                              value={item.role}
                              disabled={saving}
                              onChange={(event) =>
                                handleUserUpdate(item, {
                                  role: event.target.value,
                                })
                              }
                              aria-label={`Role for ${item.email}`}
                            >
                              {ROLES.map((role) => (
                                <option key={role} value={role}>
                                  {role}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>

                        <td>
                          <span
                            className={`admin-status ${
                              item.is_active ? "is-active" : "is-inactive"
                            }`}
                          >
                            {item.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>

                        <td>{formatDate(item.created_at)}</td>
                        <td>{formatDate(item.last_login_at)}</td>

                        <td>
                          {isAdminAccount || isSelf ? (
                            <span className="admin-protected-note">
                              Protected
                            </span>
                          ) : (
                            <button
                              type="button"
                              className={`admin-action-button ${
                                item.is_active ? "danger" : "activate"
                              }`}
                              disabled={saving}
                              onClick={() =>
                                handleUserUpdate(item, {
                                  is_active: !item.is_active,
                                })
                              }
                            >
                              {item.is_active ? (
                                <>
                                  <Ban size={14} />
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck size={14} />
                                  Activate
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            pagination={userPagination}
            onPageChange={changeUserPage}
          />
        </section>
      )}

      {activeTab === "emails" && (
        <section className="admin-section">
          <div className="admin-section-heading">
            <div>
              <h2>Approved registration emails</h2>
              <p>
                Only approved addresses can register for this organization.
              </p>
            </div>
            <span className="admin-count">
              {emailPagination.total || 0} approvals
            </span>
          </div>

          <form
            className="admin-add-email"
            onSubmit={handleAddEmail}
          >
            <label>
              <span>Approve a new email address</span>
              <input
                type="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                placeholder="employee@company.com"
                maxLength={255}
                required
                disabled={saving}
              />
            </label>

            <button type="submit" disabled={saving || !newEmail.trim()}>
              {saving ? (
                <RefreshCw size={16} className="admin-spin" />
              ) : (
                <Plus size={16} />
              )}
              Approve email
            </button>
          </form>

          <div className="admin-filters">
            <label className="admin-search">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search approved emails..."
                value={emailSearch}
                onChange={(event) => {
                  setEmailSearch(event.target.value);
                  setEmailPage(1);
                }}
              />
            </label>

            <select
              value={emailStatus}
              onChange={(event) => {
                setEmailStatus(event.target.value);
                setEmailPage(1);
              }}
              aria-label="Filter by approval status"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Revoked</option>
            </select>
          </div>

          {loading ? (
            <div className="admin-empty">
              <RefreshCw size={22} className="admin-spin" />
              <p>Loading approved emails...</p>
            </div>
          ) : emails.length === 0 ? (
            <div className="admin-empty">
              <Mail size={25} />
              <h3>No approved emails found</h3>
              <p>Add an email address above to allow registration.</p>
            </div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Email address</th>
                    <th>Status</th>
                    <th>Approved on</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {emails.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="admin-email-cell">
                          <div className="admin-email-icon">
                            <Mail size={16} />
                          </div>
                          <strong>{item.email}</strong>
                        </div>
                      </td>

                      <td>
                        <span
                          className={`admin-status ${
                            item.is_active ? "is-active" : "is-inactive"
                          }`}
                        >
                          {item.is_active ? "Approved" : "Revoked"}
                        </span>
                      </td>

                      <td>{formatDate(item.created_at)}</td>

                      <td>
                        {item.is_active ? (
                          <button
                            type="button"
                            className="admin-action-button danger"
                            disabled={saving}
                            onClick={() => handleRevokeEmail(item)}
                          >
                            <Ban size={14} />
                            Revoke
                          </button>
                        ) : (
                          <span className="admin-protected-note">
                            Not active
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            pagination={emailPagination}
            onPageChange={changeEmailPage}
          />
        </section>
      )}

      <footer className="admin-footer">
        <Building2 size={15} />
        Organization-scoped administration · TraceShield AI
      </footer>
    </main>
  );
}
