
import api from "./api";

// Fetch users belonging to the administrator's organization.
export const getAdminUsers = async (params = {}) => {
  const response = await api.get("/api/admin/users", {
    params,
  });

  return response.data;
};

// Update a user's role or account status.
export const updateAdminUser = async (userId, payload) => {
  const response = await api.patch(
    `/api/admin/users/${userId}`,
    payload
  );

  return response.data;
};

// Fetch approved email addresses.
export const getApprovedEmails = async (params = {}) => {
  const response = await api.get(
    "/api/admin/approved-emails",
    { params }
  );

  return response.data;
};

// Approve an email address for registration.
export const addApprovedEmail = async (email) => {
  const response = await api.post(
    "/api/admin/approved-emails",
    { email }
  );

  return response.data;
};

// Revoke an existing email approval.
export const revokeApprovedEmail = async (approvalId) => {
  const response = await api.delete(
    `/api/admin/approved-emails/${approvalId}`
  );

  return response.data;
};
