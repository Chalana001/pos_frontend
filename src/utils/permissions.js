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
  VIEW_SALES_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_FINANCIAL_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_INVENTORY_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_CUSTOMER_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_SUPPLIER_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_EXCEPTION_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_ANY_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_SHIFT_SUMMARY_REPORT: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_RETURNS_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  EXPORT_REPORTS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_REPORT_SCHEDULES: [ROLES.MANAGER, ROLES.ADMIN],

  // --- POS & Sales ---
  ACCESS_POS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_OFFLINE_SALES_QUEUE: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_OFFLINE_SALES_QUEUE: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_SALES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN], // අලුතින් එකතු කළා
  RECORD_SALE_PAYMENTS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_RETURNS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  OVERRIDE_STOCK: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  APPLY_WARRANTY: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  CANCEL_ORDERS: [ROLES.MANAGER, ROLES.ADMIN],
  PROCESS_RETURNS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_WARRANTIES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_WARRANTY_CLAIMS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_WARRANTY_TEMPLATES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_WARRANTY_SETTINGS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_PROMOTIONS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_LEGACY_SALES_IMPORT: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_PROMOTION_HISTORY: [ROLES.MANAGER, ROLES.ADMIN],
  // Approval is the second pair of eyes on a deep discount; the backend also refuses the
  // person who submitted it, which a role map cannot express.
  APPROVE_PROMOTIONS: [ROLES.ADMIN],
  MANAGE_PROMOTION_SETTINGS: [ROLES.ADMIN],
  MANAGE_PROMOTION_CODES: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_PROMOTION_ANALYTICS: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_DINING_TABLES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_DINING_TABLES: [ROLES.MANAGER, ROLES.ADMIN],
  OVERRIDE_PROMOTION_DISCOUNT: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_CUSTOMER_SEGMENTS: [ROLES.MANAGER, ROLES.ADMIN],
  // A cashier reads a balance to offer a redemption at the till; changing the scheme, its
  // rates or someone's points is not theirs to do.
  VIEW_LOYALTY: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_LOYALTY: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_LOYALTY_SETTINGS: [ROLES.ADMIN],
  
  // --- Customers ---
  MANAGE_CUSTOMERS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  CREATE_CUSTOMERS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  UPDATE_CUSTOMERS: [ROLES.MANAGER, ROLES.ADMIN],
  RECORD_CUSTOMER_PAYMENTS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_CUSTOMER_ORDERS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_CUSTOMER_NOTES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_CUSTOMER_NOTES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Items ---
  VIEW_ITEMS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_ITEMS: [ROLES.MANAGER, ROLES.ADMIN], // Create and edit
  MANAGE_CATEGORIES: [ROLES.MANAGER, ROLES.ADMIN],
  DELETE_ITEMS: [ROLES.ADMIN],
  
  // --- Stock ---
  VIEW_STOCK: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  ADJUST_STOCK: [ROLES.MANAGER, ROLES.ADMIN],
  TRANSFER_STOCK: [ROLES.MANAGER, ROLES.ADMIN],
  PROCESS_STOCK: [ROLES.MANAGER, ROLES.ADMIN],

  // --- Purchases ---
  VIEW_PURCHASES: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_SUPPLIERS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  NEW_PURCHASE: [ROLES.MANAGER, ROLES.ADMIN],
  CANCEL_PURCHASES: [ROLES.MANAGER, ROLES.ADMIN],
  VIEW_PURCHASE_RETURNS: [ROLES.MANAGER, ROLES.ADMIN],
  PAY_SUPPLIERS: [ROLES.MANAGER, ROLES.ADMIN],
  // Cancel-and-rebuild does the work of a cancel plus a create, so it is held by exactly
  // the roles that hold both. Must stay in step with PurchaseController's @PreAuthorize on
  // /purchases/{id}/replace, or the button renders and then 403s.
  AMEND_PURCHASE: [ROLES.MANAGER, ROLES.ADMIN],
  PROCESS_PURCHASE_RETURNS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_REORDER_PLANS: [ROLES.MANAGER, ROLES.ADMIN],
  APPROVE_REORDER_PLANS: [ROLES.ADMIN],
  // Editing a supplier and deleting one. Must stay in step with SupplierController's
  // @PreAuthorize on PUT/DELETE /suppliers/{id}: the backend enforces the role
  // independently, so a mismatch here shows up as a page that loads and then 403s.
  // (SUPER_ADMIN also holds these routes; it is a backend-only role with no entry in
  // ROLES, exactly as MANAGE_ITEMS has always been.)
  MANAGE_SUPPLIERS: [ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Shifts ---
  MANAGE_SHIFTS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_SHIFTS_HISTORY: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_BRANCH_SHIFTS: [ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Expenses & Cash Drops ---
  RECORD_EXPENSES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_EXPENSES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_EXPENSE_TYPES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_EXPENSE_TYPES: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  RECORD_CASH_DROPS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  VIEW_CASH_DROPS: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  FILTER_CASH_DROPS_BY_USER: [ROLES.MANAGER, ROLES.ADMIN],
  RECORD_OUTSIDE_SHIFT_CASH_DROPS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_BANK_ACCOUNTS: [ROLES.MANAGER, ROLES.ADMIN],
  ADMINISTER_BANK_ACCOUNTS: [ROLES.MANAGER, ROLES.ADMIN],
  
  // --- Administration ---
  VIEW_APP_CONFIGURATION: [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_APP_CONFIGURATION: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_RECEIPT_SETTINGS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_BARCODE_LABEL_SETTINGS: [ROLES.MANAGER, ROLES.ADMIN],
  MANAGE_BRANCHES: [ROLES.ADMIN],
  MANAGE_USERS: [ROLES.ADMIN],
  MANAGE_PAYMENT_METHODS: [ROLES.MANAGER, ROLES.ADMIN],
};

const BACKEND_PERMISSION_KEY = {
  VIEW_DASHBOARD: 'dashboard.read',
  VIEW_REPORTS: 'reports.view',
  VIEW_SALES_REPORTS: ['reports.view', 'reports.sales.read'],
  VIEW_FINANCIAL_REPORTS: ['reports.view', 'reports.financial.read'],
  VIEW_INVENTORY_REPORTS: ['reports.view', 'reports.inventory.read'],
  VIEW_CUSTOMER_REPORTS: ['reports.view', 'reports.customers.read'],
  VIEW_SUPPLIER_REPORTS: ['reports.view', 'reports.suppliers.read'],
  VIEW_EXCEPTION_REPORTS: ['reports.view', 'reports.exceptions.read'],
  VIEW_ANY_REPORTS: [
    'reports.view',
    'reports.sales.read',
    'reports.financial.read',
    'reports.inventory.read',
    'reports.customers.read',
    'reports.suppliers.read',
    'reports.exceptions.read',
    'reports.returns.read',
    'reports.shift-summary.read',
  ],
  VIEW_SHIFT_SUMMARY_REPORT: 'reports.shift-summary.read',
  VIEW_RETURNS_REPORTS: 'reports.returns.read',
  EXPORT_REPORTS: 'reports.export',
  MANAGE_REPORT_SCHEDULES: 'reports.schedule.manage',
  VIEW_REPORT_EXPORTS: ['reports.view', 'reports.sales.read', 'reports.customers.read', 'reports.suppliers.read', 'reports.inventory.read'],
  ACCESS_POS: 'sales.order.create',
  VIEW_OFFLINE_SALES_QUEUE: ['sales.order.create', 'sales.offline.recover'],
  MANAGE_OFFLINE_SALES_QUEUE: 'sales.offline.recover',
  VIEW_SALES: 'sales.order.read',
  RECORD_SALE_PAYMENTS: 'sales.payment.record',
  VIEW_RETURNS: 'sales.return.read',
  OVERRIDE_STOCK: 'sales.stock.override',
  APPLY_WARRANTY: 'sales.warranty.apply',
  CANCEL_ORDERS: 'sales.order.cancel',
  PROCESS_RETURNS: 'sales.return.process',
  VIEW_WARRANTIES: 'warranties.read',
  MANAGE_WARRANTY_CLAIMS: 'warranties.claim.manage',
  VIEW_WARRANTY_TEMPLATES: ['warranties.read', 'warranties.templates.manage'],
  MANAGE_WARRANTY_SETTINGS: 'warranties.templates.manage',
  MANAGE_PROMOTIONS: 'promotions.manage',
  MANAGE_LEGACY_SALES_IMPORT: 'sales.legacy-import.manage',
  VIEW_PROMOTION_HISTORY: 'promotions.read',
  APPROVE_PROMOTIONS: 'promotions.approve',
  MANAGE_PROMOTION_SETTINGS: 'promotions.settings.manage',
  MANAGE_PROMOTION_CODES: 'promotions.codes.manage',
  VIEW_PROMOTION_ANALYTICS: 'promotions.read',
  VIEW_DINING_TABLES: 'dining.tables.read',
  MANAGE_DINING_TABLES: 'dining.tables.manage',
  OVERRIDE_PROMOTION_DISCOUNT: 'promotions.manage',
  MANAGE_CUSTOMER_SEGMENTS: 'customers.segments.manage',
  VIEW_LOYALTY: 'loyalty.read',
  MANAGE_LOYALTY: 'loyalty.adjust',
  MANAGE_LOYALTY_SETTINGS: 'loyalty.settings.manage',
  MANAGE_CUSTOMERS: 'customers.read',
  CREATE_CUSTOMERS: 'customers.create',
  UPDATE_CUSTOMERS: 'customers.update',
  RECORD_CUSTOMER_PAYMENTS: 'customers.payment.record',
  VIEW_CUSTOMER_ORDERS: 'customers.orders.read',
  VIEW_CUSTOMER_NOTES: 'customers.notes.read',
  MANAGE_CUSTOMER_NOTES: 'customers.notes.manage',
  VIEW_ITEMS: 'catalog.items.read',
  MANAGE_ITEMS: 'catalog.items.manage',
  MANAGE_CATEGORIES: 'catalog.categories.manage',
  DELETE_ITEMS: 'catalog.items.delete',
  VIEW_STOCK: 'inventory.stock.read',
  ADJUST_STOCK: 'inventory.stock.adjust',
  TRANSFER_STOCK: 'inventory.transfer',
  PROCESS_STOCK: 'inventory.process',
  VIEW_PURCHASES: 'purchasing.purchase.read',
  VIEW_SUPPLIERS: ['purchasing.suppliers.read', 'purchasing.suppliers.manage'],
  PAY_SUPPLIERS: 'purchasing.suppliers.pay',
  VIEW_PURCHASE_RETURNS: ['purchasing.purchase.read', 'purchasing.returns.manage'],
  NEW_PURCHASE: 'purchasing.purchase.manage',
  AMEND_PURCHASE: 'purchasing.purchase.manage',
  PROCESS_PURCHASE_RETURNS: 'purchasing.returns.manage',
  MANAGE_REORDER_PLANS: 'purchasing.reorder.manage',
  APPROVE_REORDER_PLANS: 'purchasing.reorder.approve',
  MANAGE_SUPPLIERS: 'purchasing.suppliers.manage',
  MANAGE_SHIFTS: ['operations.shifts.self', 'operations.shifts.manage'],
  MANAGE_SHIFTS_HISTORY: 'operations.shifts.read',
  MANAGE_BRANCH_SHIFTS: 'operations.shifts.manage',
  RECORD_EXPENSES: 'finance.expenses.record',
  VIEW_EXPENSES: 'finance.expenses.read',
  VIEW_EXPENSE_TYPES: ['finance.expense-types.read', 'finance.expense-types.manage'],
  MANAGE_EXPENSE_TYPES: 'finance.expense-types.manage',
  RECORD_CASH_DROPS: 'finance.cash-drops.record',
  VIEW_CASH_DROPS: 'finance.cash-drops.read',
  FILTER_CASH_DROPS_BY_USER: 'finance.cash-drops.read',
  RECORD_OUTSIDE_SHIFT_CASH_DROPS: 'finance.cash-drops.outside-shift',
  MANAGE_BANK_ACCOUNTS: 'finance.bank-accounts.manage',
  ADMINISTER_BANK_ACCOUNTS: 'finance.bank-accounts.manage',
  VIEW_APP_CONFIGURATION: ['settings.app.read', 'settings.app.manage'],
  MANAGE_APP_CONFIGURATION: 'settings.app.manage',
  MANAGE_RECEIPT_SETTINGS: 'settings.receipt.manage',
  MANAGE_BARCODE_LABEL_SETTINGS: 'settings.barcode-labels.manage',
  MANAGE_BRANCHES: 'branches.manage',
  MANAGE_USERS: 'users.read',
  MANAGE_PAYMENT_METHODS: 'settings.payment-methods.manage',
};

export const hasPermission = (userOrRole, permission) => {
  const authorization = userOrRole && typeof userOrRole === 'object'
    ? userOrRole.authorization
    : null;
  const effectiveKeys = authorization?.effectivePermissionKeys;
  if (Array.isArray(effectiveKeys)) {
    const keys = BACKEND_PERMISSION_KEY[permission] || permission;
    return (Array.isArray(keys) ? keys : [keys]).some((key) => effectiveKeys.includes(key));
  }

  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return PERMISSIONS[permission]?.includes(role) || false;
};

export const canAccessAllBranches = (userOrRole) => {
  const scope = userOrRole && typeof userOrRole === 'object'
    ? userOrRole.authorization?.branchScope
    : null;
  if (scope) return scope.mode === 'ALL';

  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return role === ROLES.ADMIN;
};
