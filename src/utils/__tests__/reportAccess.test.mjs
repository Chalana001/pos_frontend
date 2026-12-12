import assert from "node:assert/strict";
import test from "node:test";
import {
  canQueueReportExport,
  canReadReportType,
  canShowReportLink,
  getAccessibleReportTabs,
  getSafeActiveReportTab,
  REPORT_CATEGORY_PERMISSION,
} from "../reportAccess.js";
import { hasPermission } from "../permissions.js";

test("report type maps forecast and each export to its category grant", () => {
  const inventoryReader = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.inventory.read"] } };
  assert.equal(REPORT_CATEGORY_PERMISSION.demandForecast, "VIEW_INVENTORY_REPORTS");
  assert.equal(canReadReportType(inventoryReader, "DEMAND_FORECAST", hasPermission), true);
  assert.equal(canReadReportType(inventoryReader, "EXPIRED_STOCK", hasPermission), true);
  assert.equal(canReadReportType(inventoryReader, "SALES", hasPermission), false);
});

test("server export actions require report category, export grant, and export module", () => {
  const eligible = {
    role: "CUSTOM",
    authorization: { effectivePermissionKeys: ["reports.inventory.read", "reports.export"] },
  };
  assert.equal(canQueueReportExport(eligible, "DEMAND_FORECAST", hasPermission, true), true);
  assert.equal(canQueueReportExport(eligible, "DEMAND_FORECAST", hasPermission, false), false);
  const noRead = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.export"] } };
  assert.equal(canQueueReportExport(noRead, "DEMAND_FORECAST", hasPermission, true), false);
  const noExport = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.inventory.read"] } };
  assert.equal(canQueueReportExport(noExport, "DEMAND_FORECAST", hasPermission, true), false);
});

test("broad reports.view remains a fallback for report categories", () => {
  const broad = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.view"] } };
  assert.equal(canReadReportType(broad, "SALES", hasPermission), true);
  assert.equal(canReadReportType(broad, "CUSTOMER", hasPermission), true);
});

test("category-only routes do not expose cross-category overview tabs", () => {
  const salesOnly = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.sales.read"] } };
  const basicTabs = [{ id: "overview" }];
  const salesTabs = [{ id: "salesReport" }, { id: "productPerformance" }];

  assert.deepEqual(getAccessibleReportTabs(basicTabs, salesOnly, hasPermission), []);
  assert.equal(getSafeActiveReportTab([], "overview"), null);
  const accessibleSales = getAccessibleReportTabs(salesTabs, salesOnly, hasPermission);
  assert.deepEqual(accessibleSales, salesTabs);
  assert.equal(getSafeActiveReportTab(accessibleSales, "overview"), "salesReport");
});

test("broad overview requires its sales child module and avoids unsupported report calls", () => {
  const broad = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.view"] } };
  const overview = [{ id: "overview" }];
  assert.deepEqual(getAccessibleReportTabs(overview, broad, hasPermission, (path) => path === "/reports/sales"), overview);
  assert.deepEqual(getAccessibleReportTabs(overview, broad, hasPermission, () => false), []);
  assert.equal(getSafeActiveReportTab([], "overview"), null);
});

test("financial report grants include credit aging and supplier payables", () => {
  const financeReader = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.financial.read"] } };
  const financeTabs = [{ id: "creditAging" }, { id: "supplierPayables" }, { id: "cashFlow" }];

  assert.deepEqual(getAccessibleReportTabs(financeTabs, financeReader, hasPermission), financeTabs);
});

test("report sidebar links require both category permission and child module access", () => {
  const salesOnly = { role: "CUSTOM", authorization: { effectivePermissionKeys: ["reports.sales.read"] } };
  assert.equal(canShowReportLink(salesOnly, "/reports/sales", "VIEW_SALES_REPORTS", hasPermission, () => true), true);
  assert.equal(canShowReportLink(salesOnly, "/reports/sales", "VIEW_SALES_REPORTS", hasPermission, () => false), false);
  assert.equal(canShowReportLink(salesOnly, "/reports/customers", "VIEW_CUSTOMER_REPORTS", hasPermission, () => true), false);
});
