import api from "./api";

// Fetch organization-scoped security audit events.
export const getAuditLogs = async (params = {}) => {
  const response = await api.get("/api/audit/logs", {
    params,
  });

  return response.data;
};
