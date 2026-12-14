import api from './axios';

export const rolesAPI = {
  list: () => api.get('/roles'),
  permissions: () => api.get('/roles/permissions'),
  create: (payload) => api.post('/roles', payload),
  update: (roleId, payload) => api.put(`/roles/${roleId}`, payload),
  move: (roleId, payload) => api.put(`/roles/${roleId}/position`, payload),
  updatePermissions: (roleId, payload) => api.put(`/roles/${roleId}/permissions`, payload),
};
