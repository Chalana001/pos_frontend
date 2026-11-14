import api from './axios';

export const usersAPI = {
  // POST /users
  create: (payload) => api.post("/users", payload),

  // GET /users
  list: () => api.get("/users"),

  salesFilter: (params = {}) => api.get("/users/sales-filter", { params }),

  // GET /users/{id}
  getById: (id) => api.get(`/users/${id}`),

  // PUT /users/{userId}/assign-branch
  assignBranch: (userId, payload) =>
    api.put(`/users/${userId}/assign-branch`, payload),

  // PUT /users/{userId}/status
  updateStatus: (userId, payload) =>
    api.put(`/users/${userId}/status`, payload),

  // PUT /users/{userId}/reset-password
  resetPassword: (userId, payload) =>
    api.put(`/users/${userId}/reset-password`, payload),

  getUsersByBranch: (branchId) => api.get(`/users/branch/${branchId}`),

  assignRole: (userId, payload) => api.put(`/rbac/users/${userId}/role`, payload),
  effectivePermissions: (userId) => api.get(`/rbac/users/${userId}/effective-permissions`),
  currentEffectivePermissions: () => api.get('/rbac/me/effective-permissions'),
  roles: () => api.get('/rbac/roles'),
  role: (roleId) => api.get(`/rbac/roles/${roleId}`),
  permissions: () => api.get('/rbac/permissions'),
  createRole: (payload) => api.post('/rbac/roles', payload),
  updateRole: (roleId, payload) => api.put(`/rbac/roles/${roleId}`, payload),
  setRoleStatus: (roleId, active, expectedVersion) =>
    api.patch(`/rbac/roles/${roleId}/status`, null, { params: { active, expectedVersion } }),
  ownership: () => api.get('/rbac/ownership'),
  reauthenticateOwnerTransfer: (payload) => api.post('/tenant/reauthentication/owner-transfer', payload),
  transferOwnership: (payload) => api.post('/tenant/ownership/transfer', payload),
};
