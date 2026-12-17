import api from "../lib/axios.js";

export const adminService = {
  getDashboard: async (params = {}, config = {}) => {
    const { data } = await api.get("/admin/dashboard", {
      ...config,
      params,
    });

    return data;
  },

  listUsers: async (params = {}, config = {}) => {
    const { data } = await api.get("/admin/users", {
      ...config,
      params,
    });

    return data;
  },

  getUserDetails: async (userId) => {
    const { data } = await api.get(
      `/admin/users/${encodeURIComponent(userId)}`,
    );
    return data;
  },

  updateUserStatus: async (userId, status) => {
    const { data } = await api.patch(
      `/admin/users/${encodeURIComponent(userId)}/status`,
      { status },
    );
    return data;
  },

  listRoles: async () => {
    const { data } = await api.get("/admin/roles");
    return data;
  },

  getRole: async (roleId) => {
    const { data } = await api.get(
      `/admin/roles/${encodeURIComponent(roleId)}`,
    );
    return data;
  },

  assignRole: async (userId, roleId) => {
    const { data } = await api.post(
      `/admin/users/${encodeURIComponent(userId)}/roles`,
      { roleId },
    );
    return data;
  },

  revokeRole: async (userId, roleId) => {
    const { data } = await api.delete(
      `/admin/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`,
    );
    return data;
  },

  listPermissions: async () => {
    const { data } = await api.get("/admin/permissions");
    return data;
  },

  listAuditLogs: async (params = {}, config = {}) => {
    const { data } = await api.get("/admin/audit-logs", {
      ...config,
      params,
    });

    return data;
  },
};
