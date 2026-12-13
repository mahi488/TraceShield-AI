
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  RefreshCw,
  AlertTriangle,
  Info,
  ShieldCheck,
  X,
} from "lucide-react";

import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "../services/api";

import "./Notifications.css";

function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getErrorMessage(error) {
  return (
    error.response?.data?.detail ||
    error.message ||
    "Unable to load notifications."
  );
}

function NotificationIcon({ type }) {
  const normalized = (type || "INFO").toUpperCase();

  if (normalized === "ALERT") {
    return <AlertTriangle size={18} />;
  }

  if (normalized === "SUCCESS") {
    return <ShieldCheck size={18} />;
  }

  return <Info size={18} />;
}

export default function Notifications() {
  const containerRef = useRef(null);

  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await getNotifications({
        page: 1,
        page_size: 20,
      });

      setItems(data.items || []);
      setUnreadCount(data.unread_count || 0);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  const toggleNotifications = () => {
    const nextState = !isOpen;
    setIsOpen(nextState);

    if (nextState) {
      loadNotifications();
    }
  };

  const handleMarkRead = async (notificationId) => {
    try {
      await markNotificationRead(notificationId);

      setItems((current) =>
        current.map((item) =>
          item.id === notificationId
            ? { ...item, is_read: true }
            : item
        )
      );

      setUnreadCount((count) => Math.max(0, count - 1));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;

    try {
      await markAllNotificationsRead();

      setItems((current) =>
        current.map((item) => ({ ...item, is_read: true }))
      );

      setUnreadCount(0);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="notifications-container" ref={containerRef}>
      <button
        type="button"
        className="icon-button notification-button"
        aria-label="Notifications"
        aria-expanded={isOpen}
        title="Notifications"
        onClick={toggleNotifications}
      >
        <Bell size={19} />

        {unreadCount > 0 && (
          <span className="notification-count">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notifications-dropdown">
          <div className="notifications-header">
            <div>
              <h3>Notifications</h3>
              <p>
                {unreadCount} unread notification
                {unreadCount === 1 ? "" : "s"}
              </p>
            </div>

            <button
              type="button"
              className="notifications-close"
              aria-label="Close notifications"
              onClick={() => setIsOpen(false)}
            >
              <X size={18} />
            </button>
          </div>

          <div className="notifications-toolbar">
            <button
              type="button"
              onClick={loadNotifications}
              disabled={loading}
            >
              <RefreshCw
                size={14}
                className={loading ? "notification-spinning" : ""}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={unreadCount === 0}
            >
              <CheckCheck size={14} />
              Mark all read
            </button>
          </div>

          {error && (
            <div className="notifications-error">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={14} />
              </button>
            </div>
          )}

          <div className="notifications-list">
            {loading && items.length === 0 ? (
              <div className="notifications-state">
                Loading notifications...
              </div>
            ) : items.length === 0 ? (
              <div className="notifications-state">
                <Bell size={24} />
                <strong>You're all caught up</strong>
                <span>New security updates will appear here.</span>
              </div>
            ) : (
              items.map((item) => (
                <article
                  key={item.id}
                  className={`notification-item ${
                    item.is_read ? "is-read" : "is-unread"
                  }`}
                >
                  <div
                    className={`notification-type-icon ${
                      (item.notification_type || "INFO").toLowerCase()
                    }`}
                  >
                    <NotificationIcon type={item.notification_type} />
                  </div>

                  <div className="notification-content">
                    <div className="notification-title-row">
                      <strong>{item.title}</strong>

                      {!item.is_read && (
                        <span className="notification-unread-dot" />
                      )}
                    </div>

                    <p>{item.message}</p>

                    <div className="notification-footer">
                      <time>{formatDate(item.created_at)}</time>

                      {!item.is_read && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(item.id)}
                          title="Mark as read"
                        >
                          <Check size={14} />
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>

          <div className="notifications-bottom">
            Showing the latest {items.length} notification
            {items.length === 1 ? "" : "s"}
          </div>
        </div>
      )}
    </div>
  );
}
