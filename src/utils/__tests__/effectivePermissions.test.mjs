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
