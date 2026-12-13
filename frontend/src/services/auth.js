import api from "./api";

const TOKEN_KEY = "traceshield_access_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export const saveToken = (token) => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const clearToken = () => {
  localStorage.removeItem(TOKEN_KEY);
};

export const registerUser = async (email, password) => {
  const response = await api.post("/api/auth/register", {
    email,
    password,
  });

  return response.data;
};

export const loginUser = async (email, password) => {
  const response = await api.post("/api/auth/login", {
    email,
    password,
  });

  if (response.data.access_token) {
    saveToken(response.data.access_token);
  }

  return response.data;
};

export const getCurrentUser = async () => {
  const response = await api.get("/api/auth/me");
  return response.data;
};

export const updateProfile = async (profile) => {
  const response = await api.put("/api/auth/profile", profile);
  return response.data;
};

export const updateAccountProfile = async (profile) => {
  const response = await api.patch("/api/auth/profile", profile);
  return response.data;
};

export const changeAccountPassword = async (passwordData) => {
  const response = await api.put("/api/auth/password", passwordData);
  return response.data;
};

export const logoutUser = async () => {
  try {
    if (getToken()) {
      await api.post("/api/auth/logout");
    }
  } finally {
    clearToken();
  }
};