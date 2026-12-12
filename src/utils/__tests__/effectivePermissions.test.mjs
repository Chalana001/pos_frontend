import assert from "node:assert/strict";
import test from "node:test";
import { canAccessAllBranches, hasPermission } from "../permissions.js";

test("server effective permissions override legacy role defaults", () => {
  const cashier = {
    role: "CASHIER",
    authorization: {
      effectivePermissionKeys: ["sales.order.cancel"],
    },
  };

  assert.equal(hasPermission(cashier, "CANCEL_ORDERS"), true);
  assert.equal(hasPermission(cashier, "ACCESS_POS"), false);
});

test("legacy role fallback remains available without an authorization contract", () => {
  assert.equal(hasPermission("CASHIER", "ACCESS_POS"), true);
  assert.equal(hasPermission("CASHIER", "CANCEL_ORDERS"), false);
  assert.equal(hasPermission("CASHIER", "RECORD_SALE_PAYMENTS"), true);
  assert.equal(hasPermission({
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["sales.payment.record"] },
  }, "RECORD_SALE_PAYMENTS"), true);
  assert.equal(hasPermission({
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["sales.payment.record"] },
  }, "RECORD_SALE_PAYMENTS"), true);
});

test("stock adjustment and transfer controls require their effective grants", () => {
  assert.equal(hasPermission("MANAGER", "ADJUST_STOCK"), true);
  assert.equal(hasPermission("CASHIER", "ADJUST_STOCK"), false);
  assert.equal(hasPermission("MANAGER", "TRANSFER_STOCK"), true);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["inventory.stock.adjust"] },
  }, "ADJUST_STOCK"), true);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["inventory.transfer"] },
  }, "TRANSFER_STOCK"), true);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["inventory.stock.read"] },
  }, "TRANSFER_STOCK"), false);
});

test("configuration and receipt management follow their own grants", () => {
  const reader = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["settings.app.read"] } };
  assert.equal(hasPermission(reader, "VIEW_APP_CONFIGURATION"), true);
  assert.equal(hasPermission(reader, "MANAGE_APP_CONFIGURATION"), false);
  const manager = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["settings.app.manage", "settings.receipt.manage"] } };
  assert.equal(hasPermission(manager, "VIEW_APP_CONFIGURATION"), true);
  assert.equal(hasPermission(manager, "MANAGE_RECEIPT_SETTINGS"), true);
  assert.equal(hasPermission(manager, "MANAGE_BRANCHES"), false);
  assert.equal(hasPermission("MANAGER", "MANAGE_RECEIPT_SETTINGS"), true);
  assert.equal(hasPermission("CASHIER", "MANAGE_RECEIPT_SETTINGS"), false);
});

test("stock processing is independent of stock adjustment grants", () => {
  assert.equal(hasPermission("MANAGER", "PROCESS_STOCK"), true);
  assert.equal(hasPermission("CASHIER", "PROCESS_STOCK"), false);
  const operator = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["inventory.process"] } };
  assert.equal(hasPermission(operator, "PROCESS_STOCK"), true);
  assert.equal(hasPermission(operator, "ADJUST_STOCK"), false);
  assert.equal(hasPermission({ role: "MANAGER", authorization: { effectivePermissionKeys: ["inventory.stock.adjust"] } }, "PROCESS_STOCK"), false);
});

test("sales return reads and processing use separate effective grants", () => {
  assert.equal(hasPermission("CASHIER", "VIEW_RETURNS"), true);
  assert.equal(hasPermission("CASHIER", "PROCESS_RETURNS"), false);
  assert.equal(hasPermission({
    role: "MANAGER",
    authorization: { effectivePermissionKeys: ["sales.return.read"] },
  }, "VIEW_RETURNS"), true);
  assert.equal(hasPermission({
    role: "MANAGER",
    authorization: { effectivePermissionKeys: ["sales.return.read"] },
  }, "PROCESS_RETURNS"), false);
});

test("stock override and warranty UI checks use their own effective grants", () => {
  assert.equal(hasPermission("CASHIER", "OVERRIDE_STOCK"), true);
  assert.equal(hasPermission("CASHIER", "APPLY_WARRANTY"), true);
  const cashier = {
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["sales.order.create", "sales.stock.override"] },
  };
  assert.equal(hasPermission(cashier, "OVERRIDE_STOCK"), true);
  assert.equal(hasPermission(cashier, "APPLY_WARRANTY"), false);
});

test("customer note UI checks follow effective grants with a legacy role fallback", () => {
  assert.equal(hasPermission("CASHIER", "VIEW_CUSTOMER_NOTES"), true);
  assert.equal(hasPermission("CASHIER", "MANAGE_CUSTOMER_NOTES"), true);
  assert.equal(hasPermission("CASHIER", "CREATE_CUSTOMERS"), true);
  assert.equal(hasPermission("CASHIER", "UPDATE_CUSTOMERS"), false);
  assert.equal(hasPermission("CASHIER", "RECORD_CUSTOMER_PAYMENTS"), true);
  const customerActions = {
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["customers.create", "customers.payment.record"] },
  };
  assert.equal(hasPermission(customerActions, "CREATE_CUSTOMERS"), true);
  assert.equal(hasPermission(customerActions, "UPDATE_CUSTOMERS"), false);
  assert.equal(hasPermission(customerActions, "RECORD_CUSTOMER_PAYMENTS"), true);
  assert.equal(hasPermission({
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["customers.orders.read"] },
  }, "VIEW_CUSTOMER_ORDERS"), true);
  assert.equal(hasPermission({
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["customers.notes.read"] },
  }, "VIEW_CUSTOMER_NOTES"), true);
  assert.equal(hasPermission({
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["customers.notes.read"] },
  }, "MANAGE_CUSTOMER_NOTES"), false);
  assert.equal(hasPermission("MANAGER", "MANAGE_BRANCH_SHIFTS"), true);
  assert.equal(hasPermission({
    role: "MANAGER",
    authorization: { effectivePermissionKeys: ["operations.shifts.read"] },
  }, "MANAGE_BRANCH_SHIFTS"), false);
  assert.equal(hasPermission({
    role: "MANAGER",
    authorization: { effectivePermissionKeys: ["operations.shifts.manage"] },
  }, "MANAGE_SHIFTS"), true);
});

test("all-branch access comes from the server scope when present", () => {
  assert.equal(canAccessAllBranches({
    role: "MANAGER",
    authorization: { branchScope: { mode: "ALL", branchIds: [] } },
  }), true);
  assert.equal(canAccessAllBranches({
    role: "ADMIN",
    authorization: { branchScope: { mode: "SELECTED", branchIds: [4, 9] } },
  }), false);
});

test("finance controls distinguish reading, cash-drop recording and bank administration", () => {
  const cashDropRecorder = {
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["finance.cash-drops.record"] },
  };
  assert.equal(hasPermission(cashDropRecorder, "RECORD_CASH_DROPS"), true);
  assert.equal(hasPermission(cashDropRecorder, "VIEW_CASH_DROPS"), false);
  assert.equal(hasPermission(cashDropRecorder, "MANAGE_BANK_ACCOUNTS"), false);
  assert.equal(hasPermission(cashDropRecorder, "ADMINISTER_BANK_ACCOUNTS"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["finance.bank-accounts.manage"] },
  }, "ADMINISTER_BANK_ACCOUNTS"), true);
});

test("warranty screen reads and template writes use separate grants", () => {
  const reader = {
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["warranties.read"] },
  };
  assert.equal(hasPermission(reader, "VIEW_WARRANTIES"), true);
  assert.equal(hasPermission(reader, "VIEW_WARRANTY_TEMPLATES"), true);
  assert.equal(hasPermission(reader, "MANAGE_WARRANTY_SETTINGS"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["warranties.templates.manage"] },
  }, "MANAGE_WARRANTY_SETTINGS"), true);
});

test("dining table administration is independent of branch management", () => {
  const reader = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["dining.tables.read"] } };
  assert.equal(hasPermission(reader, "VIEW_DINING_TABLES"), true);
  assert.equal(hasPermission(reader, "MANAGE_DINING_TABLES"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["dining.tables.manage"] },
  }, "MANAGE_DINING_TABLES"), true);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["branches.manage"] },
  }, "MANAGE_DINING_TABLES"), false);
});

test("category management and permanent item deletion are separate from item editing", () => {
  const editor = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["catalog.items.manage"] } };
  assert.equal(hasPermission(editor, "MANAGE_ITEMS"), true);
  assert.equal(hasPermission(editor, "MANAGE_CATEGORIES"), false);
  assert.equal(hasPermission(editor, "DELETE_ITEMS"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["catalog.categories.manage"] },
  }, "MANAGE_CATEGORIES"), true);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["catalog.items.delete"] },
  }, "DELETE_ITEMS"), true);
});

test("reorder planning and approval use separate grants", () => {
  const manager = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["purchasing.reorder.manage"] } };
  assert.equal(hasPermission(manager, "MANAGE_REORDER_PLANS"), true);
  assert.equal(hasPermission(manager, "APPROVE_REORDER_PLANS"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["purchasing.reorder.approve"] },
  }, "APPROVE_REORDER_PLANS"), true);
});

test("supplier reads, maintenance and payments use distinct grants", () => {
  const reader = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["purchasing.suppliers.read"] } };
  assert.equal(hasPermission(reader, "VIEW_SUPPLIERS"), true);
  assert.equal(hasPermission(reader, "MANAGE_SUPPLIERS"), false);
  assert.equal(hasPermission(reader, "PAY_SUPPLIERS"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["purchasing.suppliers.pay"] },
  }, "PAY_SUPPLIERS"), true);
});

test("offline queue recovery is distinct from importing queued sales", () => {
  const cashier = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["sales.order.create"] } };
  assert.equal(hasPermission(cashier, "VIEW_OFFLINE_SALES_QUEUE"), true);
  assert.equal(hasPermission(cashier, "MANAGE_OFFLINE_SALES_QUEUE"), false);
  const supervisor = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["sales.offline.recover"] } };
  assert.equal(hasPermission(supervisor, "VIEW_OFFLINE_SALES_QUEUE"), true);
  assert.equal(hasPermission(supervisor, "MANAGE_OFFLINE_SALES_QUEUE"), true);
  assert.equal(hasPermission(supervisor, "ACCESS_POS"), false);
});

test("report reads, exports and schedules use separate grants", () => {
  const reader = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.view"] } };
  assert.equal(hasPermission(reader, "VIEW_REPORTS"), true);
  assert.equal(hasPermission({ role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.sales.read"] } }, "VIEW_SALES_REPORTS"), true);
  assert.equal(hasPermission({ role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.sales.read"] } }, "VIEW_FINANCIAL_REPORTS"), false);
  assert.equal(hasPermission({
    role: "CASHIER",
    authorization: { effectivePermissionKeys: ["reports.shift-summary.read"] },
  }, "VIEW_SHIFT_SUMMARY_REPORT"), true);
  assert.equal(hasPermission(reader, "VIEW_RETURNS_REPORTS"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["reports.returns.read"] },
  }, "VIEW_RETURNS_REPORTS"), true);
  assert.equal(hasPermission(reader, "EXPORT_REPORTS"), false);
  assert.equal(hasPermission(reader, "MANAGE_REPORT_SCHEDULES"), false);
  assert.equal(hasPermission({ role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.shift-summary.read"] } }, "VIEW_SHIFT_SUMMARY_REPORT"), true);
  assert.equal(hasPermission({ role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.shift-summary.read"] } }, "VIEW_REPORTS"), false);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["reports.export", "reports.schedule.manage"] },
  }, "EXPORT_REPORTS"), true);
  assert.equal(hasPermission({
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["reports.export", "reports.schedule.manage"] },
  }, "MANAGE_REPORT_SCHEDULES"), true);
});
