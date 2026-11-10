import { test } from "node:test";
import assert from "node:assert/strict";
import { findPurchaseDuplicates } from "../purchaseDuplicates.js";

const row = (itemId, costPrice, sellingPrice, expiryDate, qty) => ({
  itemId, costPrice, sellingPrice, expiryDate, qty,
});

test("matches five fields and reports every repeat against first row", () => {
  assert.deepEqual(findPurchaseDuplicates([
    row(1, "100.00", "120", "2027-05-01", "10"),
    row(1, "100", "120.0", "2027-05-01", "10.0"),
    row(1, "100", "120", "2027-05-01", "10"),
    row(1, "100", "125", "2027-05-01", "10"),
    row(1, "100", "120", "2027-06-01", "10"),
    row(1, "100", "120", "2027-05-01", "20"),
    row(2, "100", "120", "2027-05-01", "10"),
    row(1, "101", "120", "2027-05-01", "10"),
  ]), [
    { rowIndex: 1, duplicateOfRowIndex: 0 },
    { rowIndex: 2, duplicateOfRowIndex: 0 },
  ]);
});

test("normalizes null and empty expiry and handles large input", () => {
  const rows = Array.from({ length: 150 }, (_, i) => row(i, 1, 2, null, 1));
  rows.push(row(0, "1.00", "2.000", "", "1.0"));
  assert.deepEqual(findPurchaseDuplicates(rows), [{ rowIndex: 150, duplicateOfRowIndex: 0 }]);
});
