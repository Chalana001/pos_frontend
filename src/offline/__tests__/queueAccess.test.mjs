import assert from "node:assert/strict";
import test from "node:test";
import { filterOfflineSalesForAccess } from "../queueAccess.js";

const rows = [
  { clientSaleId: "own", branchId: 2, cashierUserId: 10 },
  { clientSaleId: "coworker", branchId: 2, cashierUserId: 11 },
  { clientSaleId: "other-branch", branchId: 9, cashierUserId: 10 },
];

test("offline queue rows are limited to the cashier and authorized branches", () => {
  assert.deepEqual(
    filterOfflineSalesForAccess(rows, {
      allowedBranchIds: [2],
      currentUserId: 10,
      canReviewOtherCashiers: false,
    }).map((row) => row.clientSaleId),
    ["own"]
  );
});

test("shift supervisors can review other cashiers only inside allowed branches", () => {
  assert.deepEqual(
    filterOfflineSalesForAccess(rows, {
      allowedBranchIds: [2],
      currentUserId: 10,
      canReviewOtherCashiers: true,
    }).map((row) => row.clientSaleId),
    ["own", "coworker"]
  );
});

test("missing branch scope fails closed and legacy cashier ids fall back to current user", () => {
  assert.deepEqual(filterOfflineSalesForAccess(rows, {
    allowedBranchIds: [],
    currentUserId: 10,
    canReviewOtherCashiers: true,
  }), []);
  assert.deepEqual(
    filterOfflineSalesForAccess([{ clientSaleId: "legacy", branchId: 2 }], {
      allowedBranchIds: [2],
      currentUserId: 10,
      canReviewOtherCashiers: false,
    }).map((row) => row.clientSaleId),
    ["legacy"]
  );
});
