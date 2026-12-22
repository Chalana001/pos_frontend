import api from './axios';

export const expensesAPI = {
  create: (data) => api.post('/expenses', data),
  getAll: (params) => api.get('/expenses', { params }),
  cancel: (id, reason) => api.post(`/expenses/${id}/cancel`, { reason }, {
    meta: { suppressErrorToast: true },
  }),
  cancelAndRemake: (id, payload) => api.post(`/expenses/${id}/cancel-and-remake`, payload, {
    meta: { suppressErrorToast: true },
  }),
};
