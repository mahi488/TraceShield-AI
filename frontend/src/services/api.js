
import axios from "axios";

const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    "http://127.0.0.1:8000",
  timeout: 120000,
});

// Attach the logged-in user's JWT to protected API requests.
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(
      "traceshield_access_token"
    );

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Upload files for sensitive-data detection and redaction.
export const uploadFiles = async (files) => {
  const formData = new FormData();

  Array.from(files).forEach((file) => {
    formData.append("files", file);
  });

  const response = await api.post("/api/upload", formData);
  return response.data;
};

// Fetch dashboard statistics.
export const getDashboardOverview = async () => {
  const response = await api.get("/api/dashboard/overview");
  return response.data;
};

// Fetch scan history.
export const getScanHistory = async (params = {}) => {
  const response = await api.get("/api/dashboard/scans", {
    params,
  });

  return response.data;
};

// Fetch individual scan details.
export const getScanDetails = async (scanId) => {
  const response = await api.get(
    `/api/dashboard/scans/${scanId}`
  );

  return response.data;
};

// Fetch real cross-artifact correlations.
export const getCorrelations = async (params = {}) => {
  const response = await api.get(
    "/api/dashboard/correlations",
    { params }
  );

  return response.data;
};

// Fetch generated report history.
export const getReports = async (params = {}) => {
  const response = await api.get("/api/reports", {
    params,
  });

  return response.data;
};

// Generate a PDF report for a completed scan.
export const generateReport = async (payload) => {
  const response = await api.post(
    "/api/reports",
    payload
  );

  return response.data;
};

// Download a generated PDF report.
export const downloadReport = async (reportId) => {
  const response = await api.get(
    `/api/reports/${reportId}/download`,
    {
      responseType: "blob",
    }
  );

  return response.data;
};

// Fetch notifications for the authenticated user.
export const getNotifications = async (params = {}) => {
  const response = await api.get("/api/notifications", {
    params,
  });

  return response.data;
};

// Mark one notification as read.
export const markNotificationRead = async (notificationId) => {
  const response = await api.patch(
    `/api/notifications/${notificationId}/read`
  );

  return response.data;
};

// Mark all notifications as read.
export const markAllNotificationsRead = async () => {
  const response = await api.patch(
    "/api/notifications/read-all"
  );

  return response.data;
};

// Check backend health.
export const checkBackendHealth = async () => {
  const response = await api.get("/health");
  return response.data;
};

export default api;
