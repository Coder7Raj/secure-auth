import api from "../lib/axios";

export const authService = {
  register: async (payload) => {
    const { data } = await api.post("/auth/register", payload);
    return data;
  },

  login: async (payload) => {
    const { data } = await api.post("/auth/login", payload);
    return data;
  },

  verifyEmail: async (token) => {
    const { data } = await api.post("/auth/verify-email", { token });
    return data;
  },

  resendVerification: async (email) => {
    const { data } = await api.post("/auth/resend-verification", { email });
    return data;
  },

  getCurrentUser: async () => {
    const { data } = await api.get("/auth/me");
    return data;
  },

  refresh: async () => {
    const { data } = await api.post("/auth/refresh");
    return data;
  },

  logout: async () => {
    const { data } = await api.post("/auth/logout");
    return data;
  },

  forgotPassword: async (email) => {
    const { data } = await api.post("/auth/forgot-password", { email });
    return data;
  },

  resetPassword: async (token, password) => {
    const { data } = await api.post("/auth/reset-password", {
      token,
      password,
    });
    return data;
  },

  deactivateAccount: async (currentPassword) => {
    const { data } = await api.post("/users/me/deactivate", {
      currentPassword,
    });
    return data;
  },

  changePassword: async (payload) => {
    const { data } = await api.post("/auth/change-password", payload);
    return data;
  },

  getSessions: async () => {
    const { data } = await api.get("/auth/sessions");
    return data;
  },

  revokeSession: async (sessionId) => {
    const { data } = await api.delete(
      `/auth/sessions/${encodeURIComponent(sessionId)}`,
    );
    return data;
  },

  revokeOtherSessions: async () => {
    const { data } = await api.delete("/auth/sessions/others");
    return data;
  },
};
