export const PROTECTED_OPERATIONAL_ROLE_KEYS = Object.freeze(new Set(['OWNER', 'SUPER_ADMIN']));

export const isAssignableOperationalRole = (role) => (
  !!role?.active
  && !role.system
  && !role.protectedRole
  && !PROTECTED_OPERATIONAL_ROLE_KEYS.has(String(role.roleKey || '').toUpperCase())
  && !PROTECTED_OPERATIONAL_ROLE_KEYS.has(String(role.roleType || '').toUpperCase())
);

export const apiErrorMessage = (error, fallback) => (
  error?.response?.data?.detail
  || error?.response?.data?.message
  || fallback
);
