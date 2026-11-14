// src/utils/permissions.js

export const ROLES = {
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  CASHIER: 'CASHIER',
};

export const PERMISSIONS = {
  // --- Dashboard & Reports ---
  VIEW_DASHBOARD: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],

  // --- POS & Sales ---
  ACCESS_POS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_SALES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN], // අලුතින් එකතු කළා
  CANCEL_ORDERS: [ROLES.MANAGER, ROLES.ADMIN],
  PROCESS_RETURNS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_WARRANTY_SETTINGS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_PROMOTIONS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_PROMOTION_HISTORY: [ROLES.MANAGER, ROLES.ADMIN],
  // Approval is the second pair of eyes on a deep discount; the backend also refuses the
  // person who submitted it, which a role map cannot express.
  APPROVE_PROMOTIONS: [ROLES.ADMIN],
  MANAGE_PROMOTION_SETTINGS: [ROLES.ADMIN],
  MANAGE_PROMOTION_CODES: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_PROMOTION_ANALYTICS: [ROLES.MANAGER, ROLES.ADMIN],
  OVERRIDE_PROMOTION_DISCOUNT: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_CUSTOMER_SEGMENTS: [ROLES.MANAGER, ROLES.ADMIN],
  // A cashier reads a balance to offer a redemption at the till; changing the scheme, its
  // rates or someone's points is not theirs to do.
  VIEW_LOYALTY: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_LOYALTY: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_LOYALTY_SETTINGS: [ROLES.ADMIN],
  
  // --- Customers ---
  MANAGE_CUSTOMERS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Items ---
  VIEW_ITEMS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_ITEMS: [ROLES.MANAGER, ROLES.ADMIN], // Create, Edit, Delete
  
  // --- Stock ---
  VIEW_STOCK: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  ADJUST_STOCK: [ROLES.MANAGER, ROLES.ADMIN],
  TRANSFER_STOCK: [ROLES.MANAGER, ROLES.ADMIN],

  // --- Purchases ---
  VIEW_PURCHASES: [ROLES.MANAGER, ROLES.ADMIN],
  NEW_PURCHASE: [ROLES.MANAGER, ROLES.ADMIN],
  // Cancel-and-rebuild does the work of a cancel plus a create, so it is held by exactly
  // the roles that hold both. Must stay in step with PurchaseController's @PreAuthorize on
  // /purchases/{id}/replace, or the button renders and then 403s.
  AMEND_PURCHASE: [ROLES.MANAGER, ROLES.ADMIN],
  PROCESS_PURCHASE_RETURNS: [ROLES.MANAGER, ROLES.ADMIN],
  // Editing a supplier and deleting one. Must stay in step with SupplierController's
  // @PreAuthorize on PUT/DELETE /suppliers/{id}: the backend enforces the role
  // independently, so a mismatch here shows up as a page that loads and then 403s.
  // (SUPER_ADMIN also holds these routes; it is a backend-only role with no entry in
  // ROLES, exactly as MANAGE_ITEMS has always been.)
  MANAGE_SUPPLIERS: [ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Shifts ---
  MANAGE_SHIFTS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_SHIFTS_HISTORY: [ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Expenses & Cash Drops ---
  RECORD_EXPENSES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_BANK_ACCOUNTS: [ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Administration ---
  MANAGE_APP_CONFIGURATION: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_BRANCHES: [ROLES.ADMIN],
  MANAGE_USERS: [ROLES.ADMIN],
  MANAGE_PAYMENT_METHODS: [ROLES.MANAGER, ROLES.ADMIN],
};

// The backend catalog is authoritative once effective permissions have loaded. These
// aliases keep the existing route/menu names readable without creating a second grant list.
export const BACKEND_PERMISSION_ALIASES = Object.freeze({
  VIEW_DASHBOARD: 'reports.view',
  VIEW_REPORTS: 'reports.view',
  ACCESS_POS: 'sales.create',
  VIEW_SALES: 'sales.view',
  CANCEL_ORDERS: 'orders.cancel',
  PROCESS_RETURNS: 'sales.return',
  MANAGE_WARRANTY_SETTINGS: 'sales.view',
  MANAGE_PROMOTIONS: 'promotions.manage',
  VIEW_PROMOTION_HISTORY: 'promotions.view',
  APPROVE_PROMOTIONS: 'promotions.approve',
  MANAGE_PROMOTION_SETTINGS: 'promotions.settings.manage',
  MANAGE_PROMOTION_CODES: 'promotions.codes.manage',
  MANAGE_CUSTOMER_SEGMENTS: 'customers.view',
  VIEW_LOYALTY: 'customers.view',
  MANAGE_LOYALTY: 'settings.manage',
  MANAGE_LOYALTY_SETTINGS: 'settings.manage',
  MANAGE_CUSTOMERS: 'customers.view',
  MANAGE_ITEMS: 'products.edit',
  VIEW_ITEMS: 'products.view',
  VIEW_STOCK: 'inventory.view',
  ADJUST_STOCK: 'inventory.adjust',
  TRANSFER_STOCK: 'inventory.transfer',
  VIEW_PURCHASES: 'purchases.view',
  NEW_PURCHASE: 'purchases.create',
  AMEND_PURCHASE: 'purchases.edit',
  PROCESS_PURCHASE_RETURNS: 'purchases.return',
  MANAGE_SUPPLIERS: 'suppliers.manage',
  MANAGE_SHIFTS: 'shifts.view',
  MANAGE_SHIFTS_HISTORY: 'shifts.view',
  RECORD_EXPENSES: 'expenses.create',
  MANAGE_BANK_ACCOUNTS: 'settings.manage',
  MANAGE_USERS: 'users.manage',
  MANAGE_BRANCHES: 'branches.manage',
  MANAGE_APP_CONFIGURATION: 'settings.manage',
  MANAGE_PAYMENT_METHODS: 'settings.manage',
});

export const backendPermissionFor = (permission) =>
  BACKEND_PERMISSION_ALIASES[permission] || permission;

export const hasPermission = (userRole, permission) => {
  return PERMISSIONS[permission]?.includes(userRole) || false;
};

export const canUseEffectivePermission = (permissionKeys, ownerPermissionKeys, permission) => {
  if (!Array.isArray(permissionKeys) || !Array.isArray(ownerPermissionKeys)) return false;
  const backendKey = backendPermissionFor(permission);
  return permissionKeys.includes(backendKey) || ownerPermissionKeys.includes(backendKey);
};

export const canAccessAllBranches = (userRole) => {
  return userRole === ROLES.ADMIN;  // 🔴 ADMIN එකමයි (MANAGER එක කෙලින් කළා)
};
