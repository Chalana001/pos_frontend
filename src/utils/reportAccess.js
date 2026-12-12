export const REPORT_CATEGORY_PERMISSION = {
  overview: "VIEW_REPORTS",
  salesReport: "VIEW_SALES_REPORTS",
  productPerformance: "VIEW_SALES_REPORTS",
  customerPerformance: "VIEW_CUSTOMER_REPORTS",
  supplierPerformance: "VIEW_SUPPLIER_REPORTS",
  returnsReports: "VIEW_RETURNS_REPORTS",
  stockHealth: "VIEW_INVENTORY_REPORTS",
  expiredStock: "VIEW_INVENTORY_REPORTS",
  demandForecast: "VIEW_INVENTORY_REPORTS",
  inventoryValuation: "VIEW_INVENTORY_REPORTS",
  shiftSummary: "VIEW_SHIFT_SUMMARY_REPORT",
  cashFlow: "VIEW_FINANCIAL_REPORTS",
  profitLoss: "VIEW_FINANCIAL_REPORTS",
  creditAging: "VIEW_FINANCIAL_REPORTS",
  supplierPayables: "VIEW_FINANCIAL_REPORTS",
  stockMovement: "VIEW_INVENTORY_REPORTS",
  stockTransfers: "VIEW_INVENTORY_REPORTS",
  customerBehavior: "VIEW_CUSTOMER_REPORTS",
  performanceComparison: "VIEW_SALES_REPORTS",
  commercialIntelligence: "VIEW_SALES_REPORTS",
  exceptions: "VIEW_EXCEPTION_REPORTS",
  grnPurchases: "VIEW_INVENTORY_REPORTS",
};

export const REPORT_TAB_PATH = {
  overview: "/reports/sales",
  salesReport: "/reports/sales",
  productPerformance: "/reports/products",
  customerPerformance: "/reports/customers",
  supplierPerformance: "/reports/suppliers",
  returnsReports: "/reports/returns",
  stockHealth: "/reports/stock-health",
  expiredStock: "/reports/expired-stock",
  demandForecast: "/reports/forecast",
  inventoryValuation: "/reports/inventory",
  shiftSummary: "/reports/shifts",
  cashFlow: "/reports/cash-flow",
  profitLoss: "/reports/profit-loss",
  creditAging: "/reports/credit-aging",
  supplierPayables: "/reports/supplier-payables",
  stockMovement: "/reports/stock-movement",
  stockTransfers: "/reports/stock-transfers",
  customerBehavior: "/reports/customer-behavior",
  performanceComparison: "/reports/performance-comparison",
  commercialIntelligence: "/reports/commercial-intelligence",
  exceptions: "/reports/exceptions",
  grnPurchases: "/reports/purchases",
};

export const REPORT_TYPE_CATEGORY_PERMISSION = {
  SALES: "VIEW_SALES_REPORTS",
  PRODUCT: "VIEW_SALES_REPORTS",
  CUSTOMER: "VIEW_CUSTOMER_REPORTS",
  SUPPLIER: "VIEW_SUPPLIER_REPORTS",
  DEMAND_FORECAST: "VIEW_INVENTORY_REPORTS",
  EXPIRED_STOCK: "VIEW_INVENTORY_REPORTS",
};

export const canReadReportType = (user, reportType, hasPermission) => {
  const permission = REPORT_TYPE_CATEGORY_PERMISSION[reportType];
  return Boolean(permission && hasPermission(user, permission));
};

export const canQueueReportExport = (user, reportType, hasPermission, exportModuleEnabled) =>
  Boolean(exportModuleEnabled && hasPermission(user, "EXPORT_REPORTS") && canReadReportType(user, reportType, hasPermission));

export const getAccessibleReportTabs = (tabs, user, hasPermission, canOpenPath = () => true) =>
  (tabs || []).filter((tab) =>
    hasPermission(user, REPORT_CATEGORY_PERMISSION[tab.id] || "VIEW_REPORTS")
      && canOpenPath(REPORT_TAB_PATH[tab.id] || "/reports")
  );

export const getSafeActiveReportTab = (accessibleTabs, selectedTab) => {
  if (!accessibleTabs?.length) return null;
  return accessibleTabs.some((tab) => tab.id === selectedTab) ? selectedTab : accessibleTabs[0].id;
};

export const canShowReportLink = (user, path, permission, hasPermission, canOpenPath) =>
  Boolean(hasPermission(user, permission) && canOpenPath(path));
