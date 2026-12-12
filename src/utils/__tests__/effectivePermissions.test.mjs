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
