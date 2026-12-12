import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-hot-toast";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  Clock,
  DollarSign,
  ArrowLeftRight,
  Download,
  FileText,
  Package,
  PieChart as PieIcon,
  RotateCcw,
  ShoppingCart,
  TrendingUp,
  TrendingDown,
  Truck,
  Users,
} from "lucide-react";
import { reportsAPI } from "../api/reports.api";
import { useAppConfiguration } from "../context/AppConfigurationContext";
import { getCategoryFilterParams, isSingleCategoryMode } from "../utils/categoryMode";
import { categoriesAPI } from "../api/categories.api";
import { suppliersAPI } from "../api/suppliers.api";
import { formatCurrency } from "../utils/formatters";
import Card from "../components/common/Card";
import Button from "../components/common/Button";
import Table from "../components/common/Table";
import TablePagination from "../components/common/TablePagination";
import ClientPagination from "../components/common/ClientPagination";
import LoadingSpinner from "../components/common/LoadingSpinner";
import CustomSelect from "../components/common/CustomSelect";
import DatePicker from "../components/common/DatePicker";
import { useBranch } from "../context/BranchContext";
import { useAuth } from "../context/AuthContext";
import { hasPermission } from "../utils/permissions";
import { hasShopModule } from "../utils/subscriptionFeatures";
import { canOpenPath } from "../utils/moduleAccess";
import { REPORT_TYPE_CATEGORY_PERMISSION, canQueueReportExport, getAccessibleReportTabs, getSafeActiveReportTab } from "../utils/reportAccess";
import AgingReportView from "../components/reports/AgingReportView";
import StockMovementReportView from "../components/reports/StockMovementReportView";
import StockHealthReportView from "../components/reports/StockHealthReportView";
import ExpiredStockReportView from "../components/reports/ExpiredStockReportView";
import DemandForecastReportView from "../components/reports/DemandForecastReportView";
import GrnPurchaseReportView from "../components/reports/GrnPurchaseReportView";
import StockTransferReportView from "../components/reports/StockTransferReportView";
import ProductCategoryIntelligenceView from "../components/reports/ProductCategoryIntelligenceView";
import CustomerBehaviorReportView from "../components/reports/CustomerBehaviorReportView";
import CashierBranchComparisonView from "../components/reports/CashierBranchComparisonView";
import CommercialIntelligenceView from "../components/reports/CommercialIntelligenceView";
import ExceptionCenterView from "../components/reports/ExceptionCenterView";
import {
  ChartEmptyState,
  PremiumChartCard,
  SummaryMetric,
  ComparisonMetric,
  ValuationStatusBadge,
  StatCard,
} from "../components/reports/ReportPrimitives";
import { PremiumDonutChart, OverviewBarChart } from "../components/reports/ReportCharts";
import ReturnsReportView from "../components/reports/ReturnsReportView";
import CashFlowReportView from "../components/reports/CashFlowReportView";
import ProfitAndLossReportView from "../components/reports/ProfitAndLossReportView";
import InventoryValuationReportView from "../components/reports/InventoryValuationReportView";
import BasicOverviewView from "../components/reports/BasicOverviewView";

const PAGE_SIZE = 10;
const defaultFilters = { sortDirection: "DESC", salesSortBy: "DATE", productSortBy: "REVENUE", customerSortBy: "TOTAL_SPENT", supplierSortBy: "TOTAL_PURCHASED", itemType: "ALL", orderType: "ALL" };
const BASIC_CHART_SIZE = 8;
// Colours come from src/utils/chartTheme.js. Do not add raw hex values here.
// seriesColor() clamps instead of cycling: a 9th category must be folded into
// "Other" rather than handed a repeated hue.

const formatDateInput = (date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().split("T")[0];

const datePresetOptions = [
  { id: "allTime", label: "All Time" },
  { id: "today", label: "Today" },
  { id: "thisMonth", label: "This Month" },
  { id: "lastMonth", label: "Last Month" },
  { id: "thisYear", label: "This Year" },
  { id: "custom", label: "Custom" },
];

const productTypeOptions = [
  { value: "ALL", label: "All Types" },
  { value: "NORMAL", label: "Normal" },
  { value: "WEIGHT", label: "Weight" },
  { value: "VOLUME", label: "Volume" },
  { value: "SERVICE", label: "Service" },
  { value: "RECIPE", label: "Recipe" },
];

const sortDirectionOptions = [
  { value: "DESC", label: "Top / Highest" },
  { value: "ASC", label: "Lowest" },
];

const sortOptionsByTab = {
  salesReport: [
    { value: "DATE", label: "Date" },
    { value: "TOTAL", label: "Grand Total" },
    { value: "PAID", label: "Paid Amount" },
    { value: "DUE", label: "Due Amount" },
    { value: "DISCOUNT", label: "Discount" },
  ],
  productPerformance: [
    { value: "REVENUE", label: "Revenue" },
    { value: "QUANTITY", label: "Quantity" },
    { value: "PROFIT", label: "Profit" },
  ],
  customerPerformance: [
    { value: "TOTAL_SPENT", label: "Total Spent" },
    { value: "ORDER_COUNT", label: "Orders" },
    { value: "TOTAL_DUE", label: "Due Amount" },
    { value: "AVG_ORDER", label: "Average Order" },
    { value: "LAST_ORDER", label: "Last Order" },
  ],
  supplierPerformance: [
    { value: "TOTAL_PURCHASED", label: "Total Purchased" },
    { value: "PURCHASE_COUNT", label: "Purchases" },
    { value: "TOTAL_DUE", label: "Due Amount" },
    { value: "AVG_PURCHASE", label: "Average Purchase" },
    { value: "LAST_PURCHASE", label: "Last Purchase" },
  ],
};

const orderTypeOptions = [
  { value: "ALL", label: "All Sales" },
  { value: "CASH", label: "Cash" },
  { value: "CREDIT", label: "Credit" },
];

const pagedTabs = ["salesReport", "productPerformance", "customerPerformance", "supplierPerformance", "shiftSummary", "stockMovement", "stockTransfers", "grnPurchases"];
const REPORT_TYPE_BY_TAB = {
  salesReport: "SALES",
  productPerformance: "PRODUCT",
  customerPerformance: "CUSTOMER",
  supplierPerformance: "SUPPLIER",
  demandForecast: "DEMAND_FORECAST",
  expiredStock: "EXPIRED_STOCK",
};

const allTabs = [
  { id: "overview", label: "Overview", icon: PieIcon },
  { id: "salesReport", label: "Sales Report", icon: ShoppingCart },
  { id: "productPerformance", label: "Product Performance", icon: BarChart3 },
  { id: "customerPerformance", label: "Customer Performance", icon: Users },
  { id: "supplierPerformance", label: "Supplier Performance", icon: Truck },
  { id: "returnsReports", label: "Returns", icon: RotateCcw },
  { id: "stockHealth", label: "Stock Health", icon: Package },
  { id: "expiredStock", label: "Expiry Management", icon: Package },
  { id: "demandForecast", label: "Forecast & Reorder", icon: TrendingUp },
  { id: "inventoryValuation", label: "Inventory Valuation", icon: Package },
  { id: "shiftSummary", label: "Shift / Z Report", icon: Calendar },
  { id: "cashFlow", label: "Cash Flow", icon: TrendingUp },
  { id: "profitLoss", label: "Profit & Loss", icon: BarChart3 },
  { id: "creditAging", label: "Credit Aging", icon: Users },
  { id: "supplierPayables", label: "Supplier Payables", icon: Truck },
  { id: "stockMovement", label: "Stock Movement", icon: Package },
  { id: "stockTransfers", label: "Stock Transfers", icon: ArrowLeftRight },
  { id: "customerBehavior", label: "Customer Behavior", icon: Users },
  { id: "performanceComparison", label: "Cashier / Branch", icon: BarChart3 },
  { id: "commercialIntelligence", label: "Promotions / Returns / Warranty", icon: RotateCcw },
  { id: "exceptions", label: "Exception Center", icon: AlertCircle },
  { id: "grnPurchases", label: "GRN / Purchases", icon: Truck },
];

const tabsByMode = {
  basic: ["overview"],
  sales: ["salesReport"],
  product: ["productPerformance"],
  customer: ["customerPerformance"],
  supplier: ["supplierPerformance"],
  returns: ["returnsReports"],
  inventory: ["inventoryValuation"],
  stockHealth: ["stockHealth"],
  expiredStock: ["expiredStock"],
  forecast: ["demandForecast"],
  shifts: ["shiftSummary"],
  cashFlow: ["cashFlow"],
  profitLoss: ["profitLoss"],
  creditAging: ["creditAging"],
  supplierPayables: ["supplierPayables"],
  stockMovement: ["stockMovement"],
  stockTransfers: ["stockTransfers"],
  customerBehavior: ["customerBehavior"],
  performanceComparison: ["performanceComparison"],
  commercialIntelligence: ["commercialIntelligence"],
  exceptions: ["exceptions"],
  grnPurchases: ["grnPurchases"],
};

const pageTitleByMode = {
  basic: "Basic Reports",
  sales: "Sales Reports",
  product: "Product Reports",
  customer: "Customer Reports",
  supplier: "Supplier Reports",
  returns: "Returns Reports",
  inventory: "Inventory Valuation",
  stockHealth: "Stock Health / Reorder",
  expiredStock: "Stock Expiry Management",
  forecast: "Demand Forecast & Reorder Planning",
  shifts: "Shift / Z Reports",
  cashFlow: "Cash Flow",
  profitLoss: "Profit & Loss",
  creditAging: "Customer Credit Aging",
  supplierPayables: "Supplier Payables Aging",
  stockMovement: "Stock Movement",
  stockTransfers: "Stock Transfer Report",
  customerBehavior: "Customer Retention & Behavior",
  performanceComparison: "Cashier & Branch Comparison",
  commercialIntelligence: "Promotions, Returns & Warranty",
  exceptions: "Business Exception Center",
  grnPurchases: "GRN / Purchase Report",
};

const getPresetDateRange = (type) => {
  const now = new Date();
  let from = new Date(now);
  let to = new Date(now);

  if (type === "thisMonth") {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (type === "lastMonth") {
    from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    to = new Date(now.getFullYear(), now.getMonth(), 0);
  } else if (type === "thisYear") {
    from = new Date(now.getFullYear(), 0, 1);
  }

  return { from: formatDateInput(from), to: formatDateInput(to) };
};

const emptyPage = {
  items: [],
  page: 0,
  size: PAGE_SIZE,
  totalElements: 0,
  totalPages: 0,
  first: true,
  last: true,
};

const Reports = ({ mode = "basic" }) => {
  const { user } = useAuth();
  const { configuration } = useAppConfiguration();
  const singleCategoryMode = isSingleCategoryMode(configuration);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPreset = datePresetOptions.some((option) => option.id === searchParams.get("preset")) ? searchParams.get("preset") : "thisMonth";
  const visibleTabs = useMemo(() => {
    const visibleIds = tabsByMode[mode] || tabsByMode.basic;
    return allTabs.filter((tab) => visibleIds.includes(tab.id));
  }, [mode]);
  // visibleTabs is never empty, tabsByMode falls back to `basic` for an unknown
  // mode, so this default is belt-and-braces only.
  const accessibleTabs = useMemo(() => getAccessibleReportTabs(visibleTabs, user, hasPermission, canOpenPath), [user, visibleTabs]);
  const defaultTab = accessibleTabs[0]?.id || null;
  const [activeTab, setActiveTab] = useState(defaultTab);
  const safeActiveTab = getSafeActiveReportTab(accessibleTabs, activeTab);
  const [loading, setLoading] = useState(false);
  const [loadedTab, setLoadedTab] = useState(null);
  // Which branch the payload currently on screen belongs to. Paired with loadedTab
  // so a branch change is treated like a tab change rather than a quiet refresh.
  const [loadedBranchId, setLoadedBranchId] = useState(null);
  const [reportData, setReportData] = useState([]);
  const [pageData, setPageData] = useState(emptyPage);
  const [page, setPage] = useState(0);
  const [pageInput, setPageInput] = useState("1");
  const [profitSummary, setProfitSummary] = useState(null);
  const [ownerSummary, setOwnerSummary] = useState(null);
  const [inventorySummary, setInventorySummary] = useState(null);
  const [stockHealthSummary, setStockHealthSummary] = useState(null);
  const [expiredStockOptions, setExpiredStockOptions] = useState({ expiryStatus: "ALL", includeZeroQuantity: false, page: 0, search: "" });
  const [forecastSummary, setForecastSummary] = useState(null);
  const [forecastAccuracy, setForecastAccuracy] = useState(null);
  const [forecastOptions, setForecastOptions] = useState({ forecastDays: 30, targetCoverDays: 30, categoryId: "", supplierId: "", confidence: "", actionableOnly: false });
  const [forecastLookups, setForecastLookups] = useState({ categories: [], suppliers: [] });
  const [salesSummary, setSalesSummary] = useState(null);
  const [salesTrend, setSalesTrend] = useState({ data: [], type: "DAILY" });
  const [returnsData, setReturnsData] = useState({
    summary: null,
    topSaleItems: [],
    topPurchaseItems: [],
    reasons: [],
    trend: [],
  });
  const [basicOverview, setBasicOverview] = useState({
    categories: [],
    products: [],
    customers: [],
    suppliers: [],
    lowStock: [],
    creditDue: [],
  });
  const [productIntelligenceData, setProductIntelligenceData] = useState([]);
  const [comparisonData, setComparisonData] = useState({ cashiers: [], branches: [] });
  const [commercialData, setCommercialData] = useState({ promotions: [], warranty: null });
  const [datePreset, setDatePreset] = useState(initialPreset);
  const [dateRange, setDateRange] = useState(() => initialPreset === "custom" ? { from: searchParams.get("from") || "", to: searchParams.get("to") || "" } : getPresetDateRange(initialPreset));
  const [filterVersion, setFilterVersion] = useState(0);

  useEffect(() => {
    if (mode !== "forecast") return;
    Promise.all([singleCategoryMode ? categoriesAPI.getSingleCategories() : categoriesAPI.getAll(), suppliersAPI.list({ page: 0, size: 100 })])
      .then(([categoryResponse, supplierResponse]) => setForecastLookups({
        categories: Array.isArray(categoryResponse.data) ? categoryResponse.data : categoryResponse.data?.items || [],
        suppliers: supplierResponse.data?.items || supplierResponse.data?.content || (Array.isArray(supplierResponse.data) ? supplierResponse.data : []),
      }))
      .catch((error) => console.error("Failed to load forecast filters", error));
  }, [mode, singleCategoryMode]);
  const [exporting, setExporting] = useState(null);
  const [exportJobs, setExportJobs] = useState([]);
  const [reportSchedules, setReportSchedules] = useState([]);
  const [scheduleForm, setScheduleForm] = useState({ frequency: "DAILY", nextRunAt: "", emailTo: "" });
  const [chartsReady, setChartsReady] = useState(false);
  const [filters, setFilters] = useState(() => Object.fromEntries(Object.entries(defaultFilters).map(([key, value]) => [key, searchParams.get(key) || value])));
  const [savedViews, setSavedViews] = useState([]);

  const { selectedBranchId: operatingBranchId, branches, loadingBranches, scopeMode } = useBranch();
  const exportModuleEnabled = hasShopModule("REPORTS_EXPORT");
  const canExportReports = hasPermission(user, "EXPORT_REPORTS") && exportModuleEnabled;
  const canQueueActiveExport = canQueueReportExport(user, REPORT_TYPE_BY_TAB[safeActiveTab], hasPermission, exportModuleEnabled);
  const canQueueAnyExport = Object.keys(REPORT_TYPE_CATEGORY_PERMISSION).some((reportType) =>
    canQueueReportExport(user, reportType, hasPermission, exportModuleEnabled)
  );
  const canManageReportSchedules = hasPermission(user, "MANAGE_REPORT_SCHEDULES") && canQueueActiveExport;
  const canAggregateBranchReports = scopeMode === "ALL";
  const [selectedBranchId, setSelectedBranchId] = useState(0);
  const reportBranchOptions = useMemo(() => [
    ...(canAggregateBranchReports ? [{ value: 0, label: "All allowed branches" }] : []),
    ...branches.map((branch) => ({ value: Number(branch.id), label: branch.name })),
  ], [branches, canAggregateBranchReports]);
  const reportRef = useRef(null);
  const restoredBranchRef = useRef(false);
  const savedViewsKey = `reportViews:${window.location.hostname}:${user?.userId || user?.username || "anonymous"}:${mode}`;

  useEffect(() => {
    setChartsReady(false);
    if (loadedTab !== safeActiveTab) return undefined;
    const timer = window.setTimeout(() => setChartsReady(true), 400);
    return () => window.clearTimeout(timer);
  }, [safeActiveTab, loadedTab]);

  useEffect(() => {
    if (restoredBranchRef.current || loadingBranches) return;
    const branchValue = searchParams.get("branch");
    const requestedBranch = branchValue === null ? null : Number(branchValue);
    if (requestedBranch === 0 && canAggregateBranchReports) {
      setSelectedBranchId(0);
    } else if (Number.isFinite(requestedBranch)
        && requestedBranch > 0
        && branches.some((item) => Number(item.id) === requestedBranch)) {
      setSelectedBranchId(requestedBranch);
    } else {
      setSelectedBranchId(operatingBranchId || Number(branches[0]?.id || 0));
    }
    restoredBranchRef.current = true;
    try { setSavedViews(JSON.parse(localStorage.getItem(savedViewsKey) || "[]")); } catch { setSavedViews([]); }
  }, [branches, canAggregateBranchReports, loadingBranches, operatingBranchId, savedViewsKey, searchParams]);

  useEffect(() => {
    if (loadingBranches) return;
    const allowed = selectedBranchId === 0
      ? canAggregateBranchReports
      : branches.some((branch) => Number(branch.id) === Number(selectedBranchId));
    if (!allowed) {
      setSelectedBranchId(operatingBranchId || Number(branches[0]?.id || 0));
    }
  }, [branches, canAggregateBranchReports, loadingBranches, operatingBranchId, selectedBranchId]);

  useEffect(() => {
    const next = new URLSearchParams();
    next.set("preset", datePreset);
    if (datePreset === "custom") { if (dateRange.from) next.set("from", dateRange.from); if (dateRange.to) next.set("to", dateRange.to); }
    next.set("branch", String(selectedBranchId || 0));
    Object.entries(filters).forEach(([key, value]) => { if (value !== defaultFilters[key]) next.set(key, value); });
    setSearchParams(next, { replace: true });
  }, [datePreset, dateRange.from, dateRange.to, filters, selectedBranchId, setSearchParams]);

  const saveCurrentView = () => {
    const name = window.prompt("Saved view name");
    if (!name?.trim()) return;
    const view = { name: name.trim(), datePreset, dateRange, filters, branchId: selectedBranchId || 0 };
    const next = [...savedViews.filter((item) => item.name !== view.name), view].slice(-20);
    localStorage.setItem(savedViewsKey, JSON.stringify(next));
    setSavedViews(next);
    toast.success("Report view saved");
  };
  const loadSavedView = (view) => { setDatePreset(view.datePreset || "thisMonth"); setDateRange(view.dateRange || getPresetDateRange("thisMonth")); setFilters({ ...defaultFilters, ...(view.filters || {}) }); setSelectedBranchId(view.branchId || 0); setFilterVersion((value) => value + 1); };
  const deleteSavedView = (name) => { const next = savedViews.filter((item) => item.name !== name); localStorage.setItem(savedViewsKey, JSON.stringify(next)); setSavedViews(next); };

  useEffect(() => {
    setActiveTab(defaultTab);
    // Busy from the instant the data is discarded. This commit lands one paint
    // before the fetch-scheduling effect sees the new safeActiveTab, and without the
    // flag that paint shows the "no report loaded" empty state.
    setLoading(true);
    setLoadedTab(null);
    setReportData([]);
    setPageData(emptyPage);
    setStockHealthSummary(null);
    setForecastSummary(null);
    setExpiredStockOptions((current) => current.page === 0 ? current : { ...current, page: 0 });
    resetPage();
  }, [defaultTab]);

  const activeDateLabel = useMemo(
    () => datePresetOptions.find((option) => option.id === datePreset)?.label || "Custom",
    [datePreset]
  );

  const isPagedTab = pagedTabs.includes(safeActiveTab);
  const activeSortKey = {
    salesReport: "salesSortBy",
    productPerformance: "productSortBy",
    customerPerformance: "customerSortBy",
    supplierPerformance: "supplierSortBy",
  }[safeActiveTab];

  const formatDateTime = (value) => {
    if (!value) return "-";
    return new Date(value).toLocaleString();
  };

  const resetPage = () => {
    setPage(0);
    setPageInput("1");
  };

  const setQuickDate = (type) => {
    if (type === "allTime" && (safeActiveTab === "cashFlow" || safeActiveTab === "profitLoss")) {
      setDatePreset("thisYear");
      setDateRange(getPresetDateRange("thisYear"));
      resetPage();
      setFilterVersion((version) => version + 1);
      return;
    }
    setDatePreset(type);
    if (type === "allTime") {
      setDateRange({ from: "", to: "" });
    } else if (type !== "custom") {
      setDateRange(getPresetDateRange(type));
    }
    resetPage();
    setFilterVersion((version) => version + 1);
  };

  const handleCustomDateChange = (field, value) => {
    setDatePreset("custom");
    setDateRange((prev) => ({ ...prev, [field]: value }));
    resetPage();
    setFilterVersion((version) => version + 1);
  };

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setLoading(true);
    setLoadedTab(null);
    setReportData([]);
    setPageData(emptyPage);
    setStockHealthSummary(null);
    setForecastSummary(null);
    resetPage();
  };

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
    resetPage();
    setFilterVersion((version) => version + 1);
  };

  const goToPage = () => {
    const requestedPage = Number(pageInput);
    if (!Number.isInteger(requestedPage)) {
      setPageInput(String(page + 1));
      return;
    }
    const maxPage = pageData.totalPages > 0 ? pageData.totalPages : 1;
    setPage(Math.min(Math.max(requestedPage, 1), maxPage) - 1);
  };

  const commonParams = () => ({
    ...(dateRange.from ? { from: dateRange.from } : {}),
    ...(dateRange.to ? { to: dateRange.to } : {}),
    ...(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {}),
  });

  const setPagedResponse = (payload) => {
    const normalized = {
      ...emptyPage,
      ...(payload || {}),
      items: Array.isArray(payload?.items) ? payload.items : [],
    };
    setPageData(normalized);
    setReportData(normalized.items);
  };

  const loadBasicOverview = async (params) => {
    const hasDateRange = Boolean(dateRange.from && dateRange.to);
    const trendType = !hasDateRange || Math.abs(new Date(dateRange.to) - new Date(dateRange.from)) / 86400000 > 35 ? "MONTHLY" : "DAILY";
    const branchOnlyParams = selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {};
    const noData = Promise.resolve({ data: null });
    const salesModule = canOpenPath("/reports/sales");
    const customerModule = canOpenPath("/reports/customers");
    const supplierModule = canOpenPath("/reports/suppliers");
    const financialModule = canOpenPath("/reports/profit-loss");
    const inventoryModule = canOpenPath("/reports/inventory");

    const [
      summaryRes,
      trendRes,
      categoryRes,
      productRes,
      customerRes,
      supplierRes,
      profitSummaryRes,
      ownerSummaryRes,
      lowStockRes,
      creditDueRes,
    ] = await Promise.all([
      salesModule ? reportsAPI.salesSummary(params) : noData,
      salesModule ? reportsAPI.salesTrend({ ...params, type: trendType }) : noData,
      salesModule ? reportsAPI.salesByCategory({ ...params, categoryMode: singleCategoryMode ? "SINGLE_CATEGORY" : "MAIN_AND_SUB" }) : noData,
      salesModule ? reportsAPI.productPerformance({ ...params, page: 0, size: BASIC_CHART_SIZE, sortBy: "REVENUE", sortDirection: "DESC" }) : noData,
      customerModule ? reportsAPI.customerPerformance({ ...params, page: 0, size: BASIC_CHART_SIZE, sortBy: "TOTAL_SPENT", sortDirection: "DESC" }) : noData,
      supplierModule ? reportsAPI.supplierPerformance({ ...params, page: 0, size: BASIC_CHART_SIZE, sortBy: "TOTAL_PURCHASED", sortDirection: "DESC" }) : noData,
      financialModule ? reportsAPI.profitSummary(params) : noData,
      salesModule && dateRange.from && dateRange.to ? reportsAPI.ownerCommandCenter(params) : noData,
      inventoryModule ? reportsAPI.lowStock(branchOnlyParams) : noData,
      financialModule ? reportsAPI.creditDue(branchOnlyParams) : noData,
    ]);

    setSalesSummary(summaryRes.data);
    setSalesTrend({
      data: Array.isArray(trendRes.data) ? trendRes.data : [],
      type: trendType,
    });
    setProfitSummary(profitSummaryRes.data);
    setOwnerSummary(ownerSummaryRes.data);
    setBasicOverview({
      categories: Array.isArray(categoryRes.data) ? categoryRes.data : [],
      products: Array.isArray(productRes.data?.items) ? productRes.data.items : [],
      customers: Array.isArray(customerRes.data?.items) ? customerRes.data.items : [],
      suppliers: Array.isArray(supplierRes.data?.items) ? supplierRes.data.items : [],
      lowStock: Array.isArray(lowStockRes.data) ? lowStockRes.data : [],
      creditDue: Array.isArray(creditDueRes.data) ? creditDueRes.data : [],
    });
  };

  const generateReport = async (type) => {
    // Refreshing the tab you are already on, a date change, a filter, keeps the
    // previous payload on screen while the new one loads. Clearing it here is what
    // made the content area flash to a spinner, which unmounted the report and took
    // its pagination and scroll position with it.
    //
    // Switching to a DIFFERENT tab still clears: the shapes are unrelated, and
    // showing one report's numbers under another report's headings is worse than
    // a spinner.
    //
    // A BRANCH change clears too, and that is not the same call as a date change.
    // The heading and the branch selector update immediately, so holding the old
    // payload puts branch 1's figures under a branch 2 label, readable, and wrong.
    const isSameTabRefresh = loadedTab === type && loadedBranchId === selectedBranchId;

    setLoading(true);

    if (!isSameTabRefresh) {
      setLoadedTab(null);
      setReportData([]);
      setProfitSummary(null);
      setOwnerSummary(null);
      setInventorySummary(null);
      setStockHealthSummary(null);
      setForecastSummary(null);
      setExpiredStockOptions((current) => current.page === 0 ? current : { ...current, page: 0 });
      setSalesSummary(null);
      setSalesTrend({ data: [], type: "DAILY" });
      setReturnsData({ summary: null, topSaleItems: [], topPurchaseItems: [], reasons: [], trend: [] });
    }

    try {
      const params = commonParams();
      let response;

      if (type === "overview") {
        await loadBasicOverview(params);
        setReportData([]);
      } else if (type === "salesReport") {
        response = await reportsAPI.salesReport({
          ...params,
          page,
          size: PAGE_SIZE,
          sortBy: filters.salesSortBy,
          sortDirection: filters.sortDirection,
          orderType: filters.orderType !== "ALL" ? filters.orderType : undefined,
        });
        setPagedResponse(response.data);
      } else if (type === "productPerformance") {
        const commonProductParams = {
          ...params,
          itemType: filters.itemType !== "ALL" ? filters.itemType : undefined,
        };
        const [pageResponse, intelligenceResponse] = await Promise.all([
          reportsAPI.productPerformance({ ...commonProductParams, page, size: PAGE_SIZE, sortBy: filters.productSortBy, sortDirection: filters.sortDirection }),
          reportsAPI.productPerformance({ ...commonProductParams, page: 0, size: 100, sortBy: "REVENUE", sortDirection: "DESC" }),
        ]);
        response = pageResponse;
        setPagedResponse(pageResponse.data);
        setProductIntelligenceData(Array.isArray(intelligenceResponse.data?.items) ? intelligenceResponse.data.items : []);
      } else if (type === "customerPerformance") {
        response = await reportsAPI.customerPerformance({
          ...params,
          page,
          size: PAGE_SIZE,
          sortBy: filters.customerSortBy,
          sortDirection: filters.sortDirection,
        });
        setPagedResponse(response.data);
      } else if (type === "supplierPerformance") {
        response = await reportsAPI.supplierPerformance({
          ...params,
          page,
          size: PAGE_SIZE,
          sortBy: filters.supplierSortBy,
          sortDirection: filters.sortDirection,
        });
        setPagedResponse(response.data);
      } else if (type === "inventoryValuation") {
        response = await reportsAPI.inventoryValuation(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {});
        setInventorySummary(response.data);
        setReportData(Array.isArray(response.data?.items) ? response.data.items : []);
      } else if (type === "stockHealth") {
        response = await reportsAPI.stockHealth(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {});
        setStockHealthSummary(response.data);
        setReportData(Array.isArray(response.data?.items) ? response.data.items : []);
      } else if (type === "expiredStock") {
        response = await reportsAPI.expiredStock({
          ...(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {}),
          expiryStatus: expiredStockOptions.expiryStatus,
          includeZeroQuantity: expiredStockOptions.includeZeroQuantity,
          page: expiredStockOptions.page,
          size: PAGE_SIZE,
        });
        setStockHealthSummary(response.data);
        setReportData(Array.isArray(response.data?.items) ? response.data.items : []);
      } else if (type === "demandForecast") {
        const [forecastResponse, accuracyResponse] = await Promise.all([
          reportsAPI.demandForecast({ ...(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {}), ...forecastOptions, ...getCategoryFilterParams(forecastOptions.categoryId, singleCategoryMode), supplierId: forecastOptions.supplierId || undefined, confidence: forecastOptions.confidence || undefined }),
          reportsAPI.forecastAccuracy(),
        ]);
        response = forecastResponse;
        setForecastAccuracy(accuracyResponse.data);
        setForecastSummary(response.data);
        setReportData(Array.isArray(response.data?.items) ? response.data.items : []);
      } else if (type === "shiftSummary") {
        response = await reportsAPI.shiftSummary({
          ...params,
          page,
          size: PAGE_SIZE,
        });
        setPagedResponse(response.data);
      } else if (type === "cashFlow") {
        response = await reportsAPI.cashFlow(params);
        setReportData(response.data);
      } else if (type === "profitLoss") {
        response = await reportsAPI.profitAndLoss(params);
        setReportData(response.data);
      } else if (type === "creditAging") {
        response = await reportsAPI.creditAging(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {});
        setReportData(Array.isArray(response.data) ? response.data : []);
      } else if (type === "supplierPayables") {
        response = await reportsAPI.supplierPayablesAging(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {});
        setReportData(Array.isArray(response.data) ? response.data : []);
      } else if (type === "stockMovement") {
        response = await reportsAPI.stockMovement({ ...params, page, size: PAGE_SIZE });
        setPagedResponse(response.data);
      } else if (type === "stockTransfers") {
        response = await reportsAPI.stockTransferReport({
          ...params,
          ...(selectedBranchId && selectedBranchId !== 0 ? { branchId: selectedBranchId } : {}),
          page,
          size: PAGE_SIZE,
        });
        setPagedResponse(response.data);
      } else if (type === "customerBehavior") {
        response = await reportsAPI.customerBehavior(params);
        setReportData(response.data);
      } else if (type === "performanceComparison") {
        const [cashierResult, branchResult] = await Promise.allSettled([
          reportsAPI.cashierPerformance(params),
          reportsAPI.branchComparison(params),
        ]);
        const cashiers = cashierResult.status === "fulfilled" && Array.isArray(cashierResult.value.data) ? cashierResult.value.data : [];
        const branches = branchResult.status === "fulfilled" && Array.isArray(branchResult.value.data) ? branchResult.value.data : [];
        setComparisonData({ cashiers, branches });
        setReportData([]);
      } else if (type === "commercialIntelligence") {
        const [promotionsResponse, warrantyResponse, summaryRes] = await Promise.all([
          reportsAPI.promotionEffectiveness(params),
          reportsAPI.warrantyReport(params),
          hasPermission(user, "VIEW_RETURNS_REPORTS") && canOpenPath("/reports/returns")
            ? reportsAPI.returnsSummary(params)
            : Promise.resolve({ data: null }),
        ]);
        setCommercialData({ promotions: promotionsResponse.data || [], warranty: warrantyResponse.data || null });
        setReturnsData({ summary: summaryRes.data, topSaleItems: [], topPurchaseItems: [], reasons: [], trend: [] });
        setReportData([]);
      } else if (type === "exceptions") {
        response = await reportsAPI.exceptionCenter(params);
        setReportData(response.data);
      } else if (type === "grnPurchases") {
        response = await reportsAPI.grnReport({ ...params, page, size: PAGE_SIZE });
        setPagedResponse(response.data?.page || {});
        setInventorySummary(response.data);
      } else if (type === "returnsReports") {
        const [summaryRes, topSaleRes, topPurRes, reasonsRes, trendRes] = await Promise.all([
          reportsAPI.returnsSummary(params),
          reportsAPI.topReturnedItems({ ...params, type: "SALE", limit: 10 }),
          reportsAPI.topReturnedItems({ ...params, type: "PURCHASE", limit: 10 }),
          reportsAPI.returnReasons(params),
          reportsAPI.returnTrend(params),
        ]);
        setReturnsData({
          summary: summaryRes.data,
          topSaleItems: Array.isArray(topSaleRes.data) ? topSaleRes.data : [],
          topPurchaseItems: Array.isArray(topPurRes.data) ? topPurRes.data : [],
          reasons: Array.isArray(reasonsRes.data) ? reasonsRes.data : [],
          trend: Array.isArray(trendRes.data) ? trendRes.data : [],
        });
        setReportData([]);
      }

      setLoadedTab(type);
      setLoadedBranchId(selectedBranchId);
    } catch (error) {
      console.error(error);
      toast.error("Failed to generate report");
      setPageData(emptyPage);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!safeActiveTab) {
      setLoading(false);
      setLoadedTab(null);
      return undefined;
    }

    // Mark busy the moment a fetch is scheduled, not 250ms later when it starts.
    // The reset effects clear loadedTab immediately, so without this the debounce
    // window painted "no data, not loading", a quarter-second flash of the
    // "Choose a report type" empty state on every tab change. generateReport's
    // finally clears the flag, and this effect always schedules a run, so the
    // spinner cannot be left stranded.
    setLoading(true);
    const timer = setTimeout(() => {
      generateReport(safeActiveTab);
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    safeActiveTab,
    dateRange.from,
    dateRange.to,
    filterVersion,
    selectedBranchId,
    page,
    expiredStockOptions.expiryStatus,
    expiredStockOptions.includeZeroQuantity,
    expiredStockOptions.page,
  ]);

  useEffect(() => {
    setPageInput(String(page + 1));
  }, [page]);

  const exportToPDF = async () => {
    if (!canExportReports || !reportRef.current || exporting) return;
    setExporting("pdf");
    try {
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);
      const canvas = await html2canvas(reportRef.current, {
        scale: 1,
        backgroundColor: "#ffffff",
        useCORS: true,
      });
      const imgData = canvas.toDataURL("image/jpeg", 0.9);
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      const pageHeight = pdf.internal.pageSize.getHeight();
      const pageCount = Math.max(1, Math.ceil(pdfHeight / pageHeight));
      for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
        if (pageIndex > 0) {
          pdf.addPage();
        }
        const y = -(pageIndex * pageHeight);
        pdf.addImage(imgData, "JPEG", 0, y, pdfWidth, pdfHeight);
      }
      pdf.save(`report_${safeActiveTab}_${dateRange.from || "all-time"}.pdf`);
      toast.success("PDF downloaded");
    } catch (error) {
      console.error("PDF export failed", error);
      toast.error("Failed to export PDF");
    } finally {
      setExporting(null);
    }
  };

  const exportChartAsImage = async () => {
    if (!canExportReports || !reportRef.current || exporting) return;
    setExporting("image");
    try {
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(reportRef.current, {
        scale: 1,
        backgroundColor: "#ffffff",
        useCORS: true,
      });
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `report_${safeActiveTab}.png`;
      link.click();
      toast.success("Image downloaded");
    } catch (error) {
      console.error("Image export failed", error);
      toast.error("Failed to save image");
    } finally {
      setExporting(null);
    }
  };

  const loadExportJobs = useCallback(async () => {
    if (!canQueueAnyExport) return;
    try {
      const response = await reportsAPI.exportJobs({ page: 0, size: 5 });
      setExportJobs(response.data?.items || []);
    } catch (error) {
      console.error("Failed to load report exports", error);
    }
  }, [canQueueAnyExport]);

  const loadReportSchedules = useCallback(async () => {
    if (!canManageReportSchedules) return;
    try {
      const response = await reportsAPI.reportSchedules();
      setReportSchedules(response.data || []);
    } catch (error) {
      console.error("Failed to load report schedules", error);
    }
  }, [canManageReportSchedules]);

  useEffect(() => {
    if (!isPagedTab) return undefined;
    if (canQueueAnyExport) {
      loadExportJobs();
    }
    if (canManageReportSchedules) {
      loadReportSchedules();
    }
    if (!canQueueAnyExport) return undefined;
    const timer = window.setInterval(loadExportJobs, 5000);
    return () => window.clearInterval(timer);
  }, [canQueueAnyExport, canManageReportSchedules, isPagedTab, loadExportJobs, loadReportSchedules]);

  const buildExportParams = () => {
    const params = { ...commonParams(), reportType: REPORT_TYPE_BY_TAB[safeActiveTab], sortDirection: filters.sortDirection };
    if (safeActiveTab === "salesReport") { params.sortBy = filters.salesSortBy; if (filters.orderType !== "ALL") params.orderType = filters.orderType; }
    if (safeActiveTab === "productPerformance") { params.sortBy = filters.productSortBy; if (filters.itemType !== "ALL") params.itemType = filters.itemType; }
    if (safeActiveTab === "customerPerformance") params.sortBy = filters.customerSortBy;
    if (safeActiveTab === "supplierPerformance") params.sortBy = filters.supplierSortBy;
    if (safeActiveTab === "expiredStock") {
      params.sortBy = "expiryDate";
      if (expiredStockOptions.expiryStatus && expiredStockOptions.expiryStatus !== "ALL") params.expiryStatus = expiredStockOptions.expiryStatus;
      if (expiredStockOptions.includeZeroQuantity) params.includeZeroQuantity = true;
    }
    return params;
  };

  const handleExcelExport = async () => {
    const reportType = REPORT_TYPE_BY_TAB[safeActiveTab];
    if (!reportType || !canQueueReportExport(user, reportType, hasPermission, exportModuleEnabled)) return;

    try {
      await reportsAPI.createExportJob(buildExportParams());
      await loadExportJobs();
      toast.success("Excel export queued");
    } catch (error) {
      console.error(error);
      toast.error("Failed to export Excel");
    }
  };

  const mutateExportJob = async (action, job) => {
    if (!canQueueReportExport(user, job.reportType, hasPermission, exportModuleEnabled)) return;
    try {
      await reportsAPI[action](job.id);
      await loadExportJobs();
      toast.success(action === "deleteExportJob" ? "Export deleted" : action === "cancelExportJob" ? "Export cancelled" : "Export queued for retry");
    } catch (error) {
      console.error("Failed to update report export", error);
      toast.error("Could not update export");
    }
  };

  const createSchedule = async () => {
    if (!canManageReportSchedules) return;
    if (!scheduleForm.nextRunAt) return toast.error("Choose the first run time");
    try {
      await reportsAPI.createReportSchedule({ report: buildExportParams(), frequency: scheduleForm.frequency, nextRunAt: scheduleForm.nextRunAt, emailTo: scheduleForm.emailTo || null });
      setScheduleForm((value) => ({ ...value, nextRunAt: "" }));
      await loadReportSchedules();
      toast.success("Recurring report scheduled");
    } catch (error) {
      console.error("Failed to schedule report", error);
      toast.error("Could not schedule report");
    }
  };

  const downloadExportJob = async (job) => {
    if (!canQueueReportExport(user, job.reportType, hasPermission, exportModuleEnabled)) return;
    try {
      const response = await reportsAPI.downloadExportJob(job.id);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.download = job.fileName || `${job.reportType.toLowerCase()}-report.xlsx`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to download report export", error);
      toast.error("Export download failed");
    }
  };

  const renderPagedTable = () => {
    if (safeActiveTab === "grnPurchases") return <GrnPurchaseReportView summary={{ ...inventorySummary, page: pageData }} />;
    if (safeActiveTab === "stockMovement") return <StockMovementReportView data={reportData} totalElements={pageData.totalElements} allBranches={!selectedBranchId || selectedBranchId === 0} />;
    if (safeActiveTab === "stockTransfers") return <StockTransferReportView data={reportData} pageData={pageData} />;
    if (safeActiveTab === "shiftSummary") {
      const totalCashSales = reportData.reduce((sum, shift) => sum + Number(shift.cashSales || 0), 0);
      const totalExpected = reportData.reduce((sum, shift) => sum + Number(shift.expectedClosingCash || 0), 0);
      const totalCounted = reportData.reduce((sum, shift) => sum + Number(shift.countedCash || 0), 0);
      const totalVariance = reportData.reduce((sum, shift) => sum + Number(shift.cashDifference || 0), 0);
      const shortageCount = reportData.filter((shift) => Number(shift.cashDifference || 0) < 0).length;

      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <SummaryMetric title="Cash Sales" value={totalCashSales} helper="Shifts on this page" icon={DollarSign} accent="emerald" />
            <SummaryMetric title="Expected Cash" value={totalExpected} helper="After expenses and drops" icon={TrendingUp} accent="blue" />
            <SummaryMetric title="Counted Cash" value={totalCounted} helper="Physical closing counts" icon={DollarSign} accent="indigo" />
            <SummaryMetric title="Net Variance" value={totalVariance} helper={`${shortageCount} shifts short`} icon={AlertCircle} accent={totalVariance < 0 ? "red" : "emerald"} />
            <SummaryMetric title="Shifts" value={pageData.totalElements} helper={`${reportData.length} shown`} icon={Calendar} accent="amber" format={(value) => Number(value || 0).toLocaleString()} />
          </div>

          <div className="space-y-3 md:hidden">
            {reportData.map((shift) => (
              <button key={shift.shiftId} type="button" onClick={() => window.location.assign(`/shifts/history/${shift.shiftId}`)} className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="font-black text-slate-900">Shift #{shift.shiftId}</p><p className="mt-1 text-xs text-slate-500">{shift.cashierUsername}, {formatDateTime(shift.openedAt)}</p></div>
                  <span className={`rounded-full px-2 py-1 text-xs font-bold ${shift.shiftStatus === "CLOSED" ? "bg-slate-100 text-slate-700" : "bg-success-soft text-success"}`}>{shift.shiftStatus}</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div><p className="text-xs font-semibold text-slate-500">Cash sales</p><p className="mt-1 font-bold">{formatCurrency(shift.cashSales)}</p></div>
                  <div><p className="text-xs font-semibold text-slate-500">Variance</p><p className={`mt-1 font-black ${Number(shift.cashDifference || 0) < 0 ? "text-danger" : Number(shift.cashDifference || 0) > 0 ? "text-accent" : "text-success"}`}>{formatCurrency(shift.cashDifference)}</p></div>
                </div>
              </button>
            ))}
          </div>

          <Card className="admin-panel-card hidden overflow-hidden p-0 md:block" title="Shift Reconciliation Details">
            <Table
              columns={[
                { header: "Shift", render: (shift) => <div><p className="font-bold">#{shift.shiftId}</p><p className="text-xs text-slate-500">{shift.cashierUsername}</p></div> },
                { header: "Opened", render: (shift) => formatDateTime(shift.openedAt) },
                { header: "Orders", accessor: "orderCount" },
                { header: "Cash Sales", render: (shift) => formatCurrency(shift.cashSales) },
                { header: "Credit Sales", render: (shift) => formatCurrency(shift.creditSales) },
                { header: "Expenses", render: (shift) => formatCurrency(shift.totalExpenses) },
                { header: "Cash Drops", render: (shift) => formatCurrency(shift.totalCashDrops) },
                { header: "Expected", render: (shift) => formatCurrency(shift.expectedClosingCash) },
                { header: "Counted", render: (shift) => formatCurrency(shift.countedCash) },
                { header: "Variance", render: (shift) => <span className={`font-black ${Number(shift.cashDifference || 0) < 0 ? "text-danger" : Number(shift.cashDifference || 0) > 0 ? "text-accent" : "text-success"}`}>{formatCurrency(shift.cashDifference)}</span> },
              ]}
              data={reportData}
              onRowClick={(shift) => window.location.assign(`/shifts/history/${shift.shiftId}`)}
              getRowKey={(shift) => shift.shiftId}
            />
          </Card>
        </div>
      );
    }

    if (safeActiveTab === "salesReport") {
      return (
        <Card className="admin-panel-card overflow-hidden p-0" title="Sales Details">
          <Table
            columns={[
              { header: "Date", render: (i) => formatDateTime(i.createdAt) },
              { header: "Invoice", accessor: "invoiceNo" },
              { header: "Customer", render: (i) => <div><p className="font-semibold">{i.customerName}</p><p className="text-xs text-slate-500">{i.customerPhone || "-"}</p></div> },
              { header: "Cashier", accessor: "cashierName" },
              { header: "Type", accessor: "orderType" },
              { header: "Total", render: (i) => <span className="font-bold">{formatCurrency(i.grandTotal)}</span> },
              { header: "Paid", render: (i) => formatCurrency(i.paidAmount) },
              { header: "Due", render: (i) => <span className={(i.dueAmount || 0) > 0 ? "font-bold text-danger" : ""}>{formatCurrency(i.dueAmount)}</span> },
            ]}
            data={reportData}
          />
        </Card>
      );
    }

    if (safeActiveTab === "productPerformance") return <ProductCategoryIntelligenceView data={reportData} intelligenceData={productIntelligenceData} totalElements={pageData.totalElements} />;

    if (safeActiveTab === "customerPerformance") {
      return (
        <Card className="admin-panel-card overflow-hidden p-0" title="Customer Performance Details">
          <Table
            columns={[
              { header: "#", render: (_, i) => pageData.page * pageData.size + i + 1 },
              { header: "Customer", render: (i) => <div><p className="font-semibold">{i.customerName}</p><p className="text-xs text-slate-500">{i.phone}</p></div> },
              { header: "Orders", accessor: "orderCount" },
              { header: "Spent", render: (i) => <span className="font-bold text-accent">{formatCurrency(i.totalSpent)}</span> },
              { header: "Paid", render: (i) => formatCurrency(i.totalPaid) },
              { header: "Due", render: (i) => <span className={(i.totalDue || 0) > 0 ? "font-bold text-danger" : ""}>{formatCurrency(i.totalDue)}</span> },
              { header: "Avg Order", render: (i) => formatCurrency(i.averageOrderValue) },
              { header: "Last Order", render: (i) => formatDateTime(i.lastOrderAt) },
            ]}
            data={reportData}
          />
        </Card>
      );
    }

    if (safeActiveTab === "supplierPerformance") {
      return (
        <Card className="admin-panel-card overflow-hidden p-0" title="Supplier Performance Details">
          <Table
            columns={[
              { header: "#", render: (_, i) => pageData.page * pageData.size + i + 1 },
              { header: "Supplier", render: (i) => <div><p className="font-semibold">{i.supplierName}</p><p className="text-xs text-slate-500">{i.contactNo}</p></div> },
              { header: "Purchases", accessor: "purchaseCount" },
              { header: "Purchased", render: (i) => <span className="font-bold text-accent">{formatCurrency(i.totalPurchased)}</span> },
              { header: "Paid", render: (i) => formatCurrency(i.totalPaid) },
              { header: "Due", render: (i) => <span className={(i.totalDue || 0) > 0 ? "font-bold text-danger" : ""}>{formatCurrency(i.totalDue)}</span> },
              { header: "Avg Purchase", render: (i) => formatCurrency(i.averagePurchaseValue) },
              { header: "Last Purchase", render: (i) => formatDateTime(i.lastPurchaseAt) },
            ]}
            data={reportData}
          />
        </Card>
      );
    }

    return null;
  };

  const renderReportContent = () => {
    if (isPagedTab) return renderPagedTable();
    if (safeActiveTab === "overview") {
      return (
        <BasicOverviewView
          salesSummary={salesSummary}
          basicOverview={basicOverview}
          salesTrend={salesTrend}
          profitSummary={profitSummary}
          ownerSummary={ownerSummary}
          datePreset={datePreset}
          dateRange={dateRange}
        />
      );
    }
    if (safeActiveTab === "returnsReports") {
      return <ReturnsReportView data={returnsData} />;
    }
    if (safeActiveTab === "inventoryValuation") return <InventoryValuationReportView inventorySummary={inventorySummary} singleCategoryMode={singleCategoryMode} />;
    if (safeActiveTab === "cashFlow") return <CashFlowReportView data={reportData} />;
    if (safeActiveTab === "profitLoss") return <ProfitAndLossReportView data={reportData} />;
    if (safeActiveTab === "creditAging") return <AgingReportView data={reportData} kind="customer" />;
    if (safeActiveTab === "supplierPayables") return <AgingReportView data={reportData} kind="supplier" />;
    if (safeActiveTab === "customerBehavior") return <CustomerBehaviorReportView data={reportData} />;
    if (safeActiveTab === "performanceComparison") return <CashierBranchComparisonView cashierData={comparisonData.cashiers} branchData={comparisonData.branches} />;
    if (safeActiveTab === "commercialIntelligence") return <CommercialIntelligenceView promotions={commercialData.promotions} warranty={commercialData.warranty} returnsData={returnsData} canReadReturns={hasPermission(user, "VIEW_RETURNS_REPORTS") && canOpenPath("/reports/returns")} />;
    if (safeActiveTab === "exceptions") return <ExceptionCenterView data={reportData} />;
    if (safeActiveTab === "stockHealth") return <StockHealthReportView summary={stockHealthSummary} data={reportData} />;
    if (safeActiveTab === "expiredStock") return (
      <ExpiredStockReportView
        summary={stockHealthSummary}
        data={reportData}
        options={{
          expiryStatus: expiredStockOptions.expiryStatus,
          includeZeroQuantity: expiredStockOptions.includeZeroQuantity,
          search: expiredStockOptions.search,
          onExpiryStatusChange: (value) => setExpiredStockOptions((current) => ({ ...current, expiryStatus: value, page: 0 })),
          onIncludeZeroChange: (value) => setExpiredStockOptions((current) => ({ ...current, includeZeroQuantity: value, page: 0 })),
          onPageChange: (value) => setExpiredStockOptions((current) => ({ ...current, page: value })),
        }}
        onRefresh={() => generateReport("expiredStock")}
        onExport={canQueueActiveExport ? handleExcelExport : null}
      />
    );
    if (safeActiveTab === "demandForecast") return <DemandForecastReportView summary={forecastSummary} accuracy={forecastAccuracy} data={reportData} options={forecastOptions} lookups={forecastLookups} onOptionsChange={(next) => { setForecastOptions(next); setLoadedTab(null); }} onRefresh={() => generateReport("demandForecast")} onExport={canQueueActiveExport ? async () => { const categoryParams = getCategoryFilterParams(forecastOptions.categoryId, singleCategoryMode); await reportsAPI.createExportJob({ reportType: "DEMAND_FORECAST", branchId: selectedBranchId || null, ...forecastOptions, ...categoryParams, supplierId: forecastOptions.supplierId || null, confidence: forecastOptions.confidence || null }); await loadExportJobs(); toast.success("Forecast export queued"); } : null} onSchedule={canManageReportSchedules ? async (schedule) => { const categoryParams = getCategoryFilterParams(forecastOptions.categoryId, singleCategoryMode); await reportsAPI.createReportSchedule({ report: { reportType: "DEMAND_FORECAST", branchId: selectedBranchId || null, ...forecastOptions, ...categoryParams, supplierId: forecastOptions.supplierId || null, confidence: forecastOptions.confidence || null }, ...schedule }); await loadReportSchedules(); toast.success("Recurring forecast scheduled"); } : null} />;
    return null;
  };

  // On the frame the `mode` prop changes, visibleTabs and the page title recompute
  // during render, but safeActiveTab only catches up in an effect. loadedTab ===
  // safeActiveTab was therefore still true against the OUTGOING tab, so the previous
  // report's content rendered for one frame underneath the incoming report's
  // title. Requiring the loaded tab to belong to the current mode closes that gap
  // in the same render, with no extra state.
  const loadedTabInCurrentMode = accessibleTabs.some((tab) => tab.id === loadedTab);
  const hasActiveReportData = loadedTab === safeActiveTab && loadedTabInCurrentMode;
  // Data is loaded, but for a report that is no longer on screen. We are between
  // routes. Show the spinner rather than the "choose a report type" empty state,
  // which would otherwise flash instead.
  const isSwitchingReport = loadedTab !== null && !loadedTabInCurrentMode;

  return (
    <div className="page-enter space-y-6 pb-10">
      <div className="page-section-enter flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-800">{pageTitleByMode[mode] || "Reports"}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "basic" ? "Quick chart overview for business direction." : mode === "cashFlow" ? "Cash-only business inflows, outflows, and daily movement." : mode === "profitLoss" ? "Canonical revenue, cost, margin, and operating profit statement." : mode === "creditAging" ? "Current outstanding customer credit grouped by invoice age and collection priority." : mode === "supplierPayables" ? "Current supplier obligations grouped by purchase age and payment priority." : mode === "stockMovement" ? "Opening, inflow, outflow, processing, and closing stock reconciliation." : mode === "stockTransfers" ? "Branch transfer counts, movement quantities, and transfer drill-downs." : mode === "stockHealth" ? "Current stock coverage, reorder suggestions, and expiry risk." : mode === "expiredStock" ? "Batch-level expired and expiring stock with cost exposure and supplier references." : mode === "forecast" ? "Confidence-labelled demand projections and practical reorder planning." : mode === "grnPurchases" ? "Received goods value, supplier returns, and linked purchase payment status." : mode === "customerBehavior" ? "New, returning, repeat, value, and inactivity behavior for registered customers." : mode === "performanceComparison" ? "Sales, orders, discounts, returns, refunds, and expenses by cashier and branch." : mode === "commercialIntelligence" ? "Bill-promotion usage, return impact, and warranty status intelligence." : mode === "exceptions" ? "Current and period-based business risks requiring owner or manager attention." : "Detailed paginated report data with Excel export."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {canExportReports && hasActiveReportData && !isPagedTab && (
            <>
              <Button variant="outline" size="sm" onClick={exportChartAsImage} disabled={!!exporting}>
                <PieIcon size={16} className="mr-2" /> {exporting === "image" ? "Saving..." : "Save Image"}
              </Button>
              <Button variant="outline" size="sm" onClick={exportToPDF} disabled={!!exporting}>
                <Download size={16} className="mr-2" /> {exporting === "pdf" ? "Preparing..." : "Download PDF"}
              </Button>
            </>
          )}
          {!(["creditAging", "supplierPayables", "stockHealth", "expiredStock"].includes(mode)) && <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm">
          <Calendar size={16} className="text-slate-500" />
          {activeDateLabel}
          <span className="text-slate-600">|</span>
          <span className="font-medium text-slate-500">{datePreset === "allTime" ? "All records" : `${dateRange.from} to ${dateRange.to}`}</span>
        </div>}
        </div>
      </div>

      <Card className="admin-panel-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button variant="secondary" onClick={saveCurrentView}>Save Current View</Button>
          <CustomSelect
            value=""
            placeholder="Load saved view..."
            onChange={(name) => { const view = savedViews.find((item) => item.name === name); if (view) loadSavedView(view); }}
            options={savedViews.map((view) => ({ value: view.name, label: view.name }))}
            className="min-w-0 flex-1"
            buttonClassName="h-10 py-0 rounded-xl"
          />
          {savedViews.length > 0 && <Button variant="secondary" onClick={() => { const name = window.prompt("Saved view name to delete"); if (name) deleteSavedView(name); }}>Delete View</Button>}
          {reportBranchOptions.length > 1 && (
            <div className="min-w-[190px]">
              <label className="mb-1 block text-xs font-semibold text-slate-500">Report branch scope</label>
              <CustomSelect
                value={selectedBranchId}
                onChange={(value) => {
                  setSelectedBranchId(Number(value));
                  resetPage();
                  setFilterVersion((version) => version + 1);
                }}
                options={reportBranchOptions}
                valueKey="value"
                labelKey="label"
                buttonClassName="h-10 py-0 rounded-xl"
              />
            </div>
          )}
          <p className="text-xs font-semibold text-slate-500">Filters are stored in the URL for sharing and reload.</p>
        </div>
      </Card>

      {!(["creditAging", "supplierPayables", "stockHealth", "expiredStock"].includes(mode)) && <Card className="admin-panel-card overflow-visible p-0">
        <div className="inventory-filter-bar border-b border-slate-100 bg-slate-50/50 p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="flex flex-wrap gap-2">
              {datePresetOptions.filter((option) => !(["cashFlow", "profitLoss"].includes(mode) && option.id === "allTime")).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setQuickDate(option.id)}
                  className={`h-[38px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
                    datePreset === option.id
                      ? "border-slate-200 bg-accent text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center xl:ml-auto">
              <DatePicker
                value={dateRange.from}
                onChange={(value) => handleCustomDateChange("from", value)}
                buttonClassName="h-[38px] rounded-xl"
              />
              <span className="hidden text-sm text-slate-500 sm:inline">to</span>
              <DatePicker
                value={dateRange.to}
                onChange={(value) => handleCustomDateChange("to", value)}
                buttonClassName="h-[38px] rounded-xl"
              />
            </div>
          </div>

          {isPagedTab && !["shiftSummary", "stockMovement", "stockTransfers", "grnPurchases"].includes(safeActiveTab) && (
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <CustomSelect
                value={filters[activeSortKey]}
                onChange={(value) => handleFilterChange(activeSortKey, value)}
                options={sortOptionsByTab[safeActiveTab]}
                buttonClassName="h-[38px] py-0 font-semibold shadow-sm focus:ring-accent"
              />
              <CustomSelect
                value={filters.sortDirection}
                onChange={(value) => handleFilterChange("sortDirection", value)}
                options={sortDirectionOptions}
                buttonClassName="h-[38px] py-0 font-semibold shadow-sm focus:ring-accent"
              />
              {safeActiveTab === "productPerformance" && (
                <CustomSelect
                  value={filters.itemType}
                  onChange={(value) => handleFilterChange("itemType", value)}
                  options={productTypeOptions}
                  buttonClassName="h-[38px] py-0 font-semibold shadow-sm focus:ring-accent"
                />
              )}
              {safeActiveTab === "salesReport" && (
                <CustomSelect
                  value={filters.orderType}
                  onChange={(value) => handleFilterChange("orderType", value)}
                  options={orderTypeOptions}
                  buttonClassName="h-[38px] py-0 font-semibold shadow-sm focus:ring-accent"
                />
              )}
            </div>
          )}
        </div>
      </Card>}

      {accessibleTabs.length > 1 && (
        <div className="page-section-enter flex flex-wrap gap-2 border-b border-slate-200 pb-2">
          {accessibleTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`report-tab-chip flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                safeActiveTab === tab.id ? "bg-accent text-white shadow-md" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <tab.icon size={16} /> {tab.label}
            </button>
          ))}
        </div>
      )}

      <div className="min-h-[500px]">
        {/* A spinner only when there is genuinely nothing to show, first load of
            a tab. On a refresh of the tab you are already viewing, the previous
            render is held at reduced opacity instead, so the layout does not jump
            and the report is not unmounted mid-fetch. */}
        {!safeActiveTab ? (
          <div role="status" className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 py-20 text-center">
            <PieIcon size={48} className="mx-auto mb-4 text-slate-500" />
            <h3 className="text-lg font-semibold text-slate-700">Report access changed</h3>
            <p className="text-slate-500">You no longer have permission to view this report.</p>
          </div>
        ) : (loading || isSwitchingReport) && !hasActiveReportData ? (
          <div className="flex h-64 items-center justify-center">
            <LoadingSpinner size="lg" text="Analyzing data..." />
          </div>
        ) : !hasActiveReportData ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 py-20 text-center">
            <PieIcon size={48} className="mx-auto mb-4 text-slate-600" />
            <h3 className="text-lg font-medium text-slate-600">Loading Report</h3>
            <p className="text-slate-500">Choose a report type or date range to refresh the data.</p>
          </div>
        ) : (
          <div
            className={`space-y-6 transition-opacity duration-200 ${loading ? "pointer-events-none opacity-50" : "opacity-100"}`}
            aria-busy={loading}
          >
            <div className="mb-4 flex items-center justify-end gap-2">
              {/* The dimmed content says "busy" but not why. This says it in words,
                  and it sits in an existing row so nothing shifts when it appears. */}
              {loading && (
                <span className="mr-auto flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-accent" />
                  Updating…
                </span>
              )}
              {isPagedTab && canQueueActiveExport && (
                <Button variant="outline" size="sm" onClick={handleExcelExport}>
                  <Download size={16} className="mr-2" /> Export Excel
                </Button>
              )}
            </div>

            {isPagedTab && canManageReportSchedules && (
              <Card className="p-4">
                <h3 className="text-sm font-black text-slate-800">Schedule This Report</h3>
                <p className="mt-1 text-xs text-slate-500">Generate the current filtered report automatically and optionally email it.</p>
                <div className="mt-3 grid gap-3 md:grid-cols-4">
                  <CustomSelect
                    value={scheduleForm.frequency}
                    onChange={(v) => setScheduleForm((value) => ({ ...value, frequency: v }))}
                    options={[{ value: "DAILY", label: "Daily" }, { value: "WEEKLY", label: "Weekly" }, { value: "MONTHLY", label: "Monthly" }]}
                    buttonClassName="h-10 py-0 rounded-xl"
                  />
                  <input aria-label="Email recipient (optional)" type="datetime-local" className="h-10 rounded-xl border border-slate-200 px-3 text-sm" value={scheduleForm.nextRunAt} onChange={(event) => setScheduleForm((value) => ({ ...value, nextRunAt: event.target.value }))} />
                  <input aria-label="Email recipient (optional)" type="email" placeholder="Email recipient (optional)" className="h-10 rounded-xl border border-slate-200 px-3 text-sm" value={scheduleForm.emailTo} onChange={(event) => setScheduleForm((value) => ({ ...value, emailTo: event.target.value }))} />
                  <Button variant="outline" onClick={createSchedule}>Create Schedule</Button>
                </div>
                {reportSchedules.length > 0 && <div className="mt-4 divide-y divide-slate-100">
                  {reportSchedules.map((schedule) => <div key={schedule.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div><p className="text-sm font-bold text-slate-800">{schedule.reportType}, {schedule.frequency}</p><p className="text-xs text-slate-500">Next: {new Date(schedule.nextRunAt).toLocaleString()}{schedule.emailTo ? `, ${schedule.emailTo}` : ""}</p></div>
                    <div className="flex gap-2"><Button variant="outline" size="sm" onClick={async () => { await reportsAPI.setReportScheduleEnabled(schedule.id, !schedule.enabled); await loadReportSchedules(); }}>{schedule.enabled ? "Pause" : "Resume"}</Button><Button variant="outline" size="sm" onClick={async () => { await reportsAPI.deleteReportSchedule(schedule.id); await loadReportSchedules(); }}>Delete</Button></div>
                  </div>)}
                </div>}
              </Card>
            )}

            {isPagedTab && canQueueAnyExport && exportJobs.length > 0 && (
              <Card className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-slate-800">Recent Excel Exports</h3>
                    <p className="text-xs text-slate-500">Queued exports continue in the background.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={loadExportJobs}>Refresh</Button>
                </div>
                <div className="mt-3 divide-y divide-slate-100">
                  {exportJobs.map((job) => (
                    <div key={job.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-bold text-slate-800">{job.reportType} report</p>
                        <p className="text-xs text-slate-500">{new Date(job.createdAt).toLocaleString()}, {job.status}</p>
                        {job.errorMessage && <p className="mt-1 text-xs font-semibold text-danger">{job.errorMessage}</p>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {job.downloadable && <Button variant="outline" size="sm" onClick={() => downloadExportJob(job)}><Download size={14} className="mr-2" />Download</Button>}
                        {job.status === "QUEUED" && <Button variant="outline" size="sm" onClick={() => mutateExportJob("cancelExportJob", job)}>Cancel</Button>}
                        {job.status === "FAILED" && <Button variant="outline" size="sm" onClick={() => mutateExportJob("retryExportJob", job)}>Retry</Button>}
                        {job.status !== "PROCESSING" && <Button variant="outline" size="sm" onClick={() => mutateExportJob("deleteExportJob", job)}>Delete</Button>}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <div ref={reportRef} className="admin-panel-card overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/60 px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                    {allTabs.find((tab) => tab.id === safeActiveTab)?.label || "Report"}
                  </h2>
                  <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">{["creditAging", "supplierPayables", "stockHealth", "expiredStock"].includes(mode) ? "Current position as of generation time" : `Period: ${datePreset === "allTime" ? "All Time" : `${dateRange.from} to ${dateRange.to}`}`}</p>
                </div>
                <p className="text-xs font-medium text-slate-500 sm:text-right">Generated: {new Date().toLocaleString()}</p>
              </div>

              {/* Charts mount on an idle callback so they do not block the first
                  paint. That leaves up to 400ms with nothing in the body, an
                  empty box read as a third loading state after the spinner had
                  already gone. Hold the spinner until the content is real. */}
              <div className="p-4 sm:p-5">
                {chartsReady ? (
                  renderReportContent()
                ) : (
                  <div className="flex h-40 items-center justify-center">
                    <LoadingSpinner size="md" />
                  </div>
                )}
              </div>
            </div>

            {isPagedTab && (
              <Card className="overflow-hidden p-0">
                <TablePagination
                  summary={`Showing ${reportData.length} of ${pageData.totalElements} records. Page ${page + 1} of ${
                    pageData.totalPages === 0 ? 1 : pageData.totalPages
                  }`}
                  page={page}
                  pageInput={pageInput}
                  totalPages={pageData.totalPages}
                  loading={loading}
                  onPageChange={setPage}
                  onPageInputChange={setPageInput}
                  onGoToPage={goToPage}
                />
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Reports;
