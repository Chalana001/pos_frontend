import React, { useCallback, useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useAppConfiguration } from "../../context/AppConfigurationContext";
import { useLanguage } from "../../context/LanguageContext";
import { hasPermission } from "../../utils/permissions";
import { hasPlanFeature } from "../../utils/subscriptionFeatures";
import { canShowReportLink } from "../../utils/reportAccess";
import { canOpenPath, moduleForPath } from "../../utils/moduleAccess";
import LockedFeatureDialog from "../common/LockedFeatureDialog";
import { BRAND_MARK, BRAND_NAME, BRAND_WORDMARK } from "../../utils/branding";
import { APP_VERSION } from "../../data/versionHistory";
import { History } from "lucide-react";
import { isSidebarInline } from '../../utils/sidebarLayout';
import {
  DashboardIcon,
  PosIcon,
  SalesIcon,
  PromotionsIcon,
  LoyaltyIcon,
  ItemsIcon,
  CustomersIcon,
  WarrantiesIcon,
  SuppliersIcon,
  ShiftsIcon,
  ExpensesIcon,
  CashDropsIcon,
  StockIcon,
  PurchaseIcon,
  ReportsIcon,
  ConfigurationIcon,
} from "./navIcons";
import {
  ChevronDown,
  ChevronRight,
  X,
} from "lucide-react";

const Sidebar = ({ isOpen, setIsOpen, isDesktopCollapsed, setIsDesktopCollapsed }) => {
  const { user } = useAuth();
  const { configuration } = useAppConfiguration();
  const { t } = useLanguage();
  const location = useLocation();
  const canUseFeature = (feature) => hasPlanFeature(user?.planName, feature);
  const canOpenReportLink = (path, permission) => canShowReportLink(user, path, permission, hasPermission, canOpenPath);

  // ✅ detect sub routes
  const isItemsRoute = location.pathname.startsWith("/items");
  const isEditingItem = /^\/items\/\d+\/edit$/.test(location.pathname);

  const isCustomersRoute = location.pathname.startsWith("/customers");
  const isEditingCustomer = /^\/customers\/\d+\/edit$/.test(location.pathname);
  const isViewingCustomer = /^\/customers\/\d+$/.test(location.pathname);

  const isShiftsRoute = location.pathname.startsWith("/shifts");
  const isExpensesRoute = location.pathname.startsWith("/expenses");
  const isCashDropsRoute = location.pathname.startsWith("/cash-drops");

  const isStockRoute =
    location.pathname.startsWith("/stock") ||
    location.pathname.startsWith("/stocks");

  const isSuppliersRoute = location.pathname.startsWith("/suppliers");
  const isViewingSupplier = /^\/suppliers\/\d+$/.test(location.pathname);
  const isPurchaseRoute = location.pathname.startsWith("/purchases");
  const isWarrantyRoute =
    location.pathname.startsWith("/warranties") &&
    !location.pathname.startsWith("/warranties/settings");
  const isConfigurationRoute =
    location.pathname.startsWith("/app-configuration") ||
    location.pathname.startsWith("/branches") ||
    location.pathname.startsWith("/dining-tables") ||
    location.pathname.startsWith("/receipt-settings") ||
    location.pathname.startsWith("/users") ||
    location.pathname.startsWith("/roles") ||
    location.pathname.startsWith("/warranties/settings") ||
    location.pathname.startsWith("/settings/payment-methods") ||
    location.pathname.startsWith("/settings/cash-denominations");
  const isReportsRoute = location.pathname.startsWith("/reports");

  // 🟢 අලුතින් එකතු කළ Sales Route Detection
  const isSalesRoute = location.pathname.startsWith("/sales") || location.pathname.startsWith("/offline-sales");

  const isPromotionsRoute = location.pathname.startsWith("/promotions");

  // ✅ dropdown open states
  // Which locked module the shop just tapped, if any.
  const [lockedModule, setLockedModule] = useState(null);
  const [openItems, setOpenItems] = useState(false);
  const [openCustomers, setOpenCustomers] = useState(false);
  const [openSuppliers, setOpenSuppliers] = useState(false);
  const [openShifts, setOpenShifts] = useState(false);
  const [openStock, setOpenStock] = useState(false);
  const [openPurchase, setOpenPurchase] = useState(false);
  const [openExpenses, setOpenExpenses] = useState(false);
  const [openCashDrops, setOpenCashDrops] = useState(false);
  const [openSales, setOpenSales] = useState(false); // 🟢 Sales dropdown state
  const [openPromotions, setOpenPromotions] = useState(false);
  const [openWarranties, setOpenWarranties] = useState(false);
  const [openReports, setOpenReports] = useState(false);
  const [openConfiguration, setOpenConfiguration] = useState(false);

  // Only useState setters, which React guarantees are stable - so an empty
  // dependency list is correct here, and it lets the twelve route effects
  // below list this function without re-running on every render.
  const closeAllDropdowns = useCallback(() => {
    setOpenItems(false);
    setOpenCustomers(false);
    setOpenSuppliers(false);
    setOpenShifts(false);
    setOpenStock(false);
    setOpenPurchase(false);
    setOpenExpenses(false);
    setOpenCashDrops(false);
    setOpenSales(false);
    setOpenPromotions(false);
    setOpenWarranties(false);
    setOpenReports(false);
    setOpenConfiguration(false);
  }, []);

  const openOnlyDropdown = useCallback((key) => {
    closeAllDropdowns();
    if (key === "items") setOpenItems(true);
    if (key === "customers") setOpenCustomers(true);
    if (key === "suppliers") setOpenSuppliers(true);
    if (key === "shifts") setOpenShifts(true);
    if (key === "stock") setOpenStock(true);
    if (key === "purchase") setOpenPurchase(true);
    if (key === "expenses") setOpenExpenses(true);
    if (key === "cashdrops") setOpenCashDrops(true);
    if (key === "sales") setOpenSales(true);
    if (key === "promotions") setOpenPromotions(true);
    if (key === "warranties") setOpenWarranties(true);
    if (key === "reports") setOpenReports(true);
    if (key === "configuration") setOpenConfiguration(true);
  }, [closeAllDropdowns]);

  const toggleDropdown = (key, currentlyOpen, trigger) => {
    if (currentlyOpen) {
      closeAllDropdowns();
      return;
    }
    openOnlyDropdown(key);
    // The children render below the row on the next frame. Bring the whole group into
    // view then, so a group near the bottom does not open under the fold and leave the
    // user scrolling for the very thing they just asked for. "nearest" moves the list
    // only as far as it must, so a group already in view does not jump.
    if (trigger) {
      requestAnimationFrame(() =>
        trigger.parentElement?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    }
  };

  const handleSidebarOpen = () => {
    if (isSidebarInline()) {
      setIsDesktopCollapsed(false);
      return;
    }
    setIsOpen(true);
  };

  const handleSidebarClose = () => {
    if (isSidebarInline()) {
      setIsDesktopCollapsed(true);
      return;
    }
    setIsOpen(false);
  };

  // ✅ auto open dropdown when inside those routes
  useEffect(() => {
    if (isItemsRoute) openOnlyDropdown("items");
  }, [isItemsRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isCustomersRoute) openOnlyDropdown("customers");
  }, [isCustomersRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isSuppliersRoute) openOnlyDropdown("suppliers");
  }, [isSuppliersRoute, openOnlyDropdown]);

  useEffect(() => { 
    if (isShiftsRoute) openOnlyDropdown("shifts");
   }, [isShiftsRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isStockRoute) openOnlyDropdown("stock");
  }, [isStockRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isPurchaseRoute) openOnlyDropdown("purchase");
  }, [isPurchaseRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isExpensesRoute) openOnlyDropdown("expenses");
  }, [isExpensesRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isCashDropsRoute) openOnlyDropdown("cashdrops");
  }, [isCashDropsRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isWarrantyRoute) openOnlyDropdown("warranties");
  }, [isWarrantyRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isConfigurationRoute) openOnlyDropdown("configuration");
  }, [isConfigurationRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isReportsRoute) openOnlyDropdown("reports");
  }, [isReportsRoute, openOnlyDropdown]);

  // 🟢 Auto open Sales Dropdown
  useEffect(() => {
    if (isSalesRoute) openOnlyDropdown("sales");
  }, [isSalesRoute, openOnlyDropdown]);

  useEffect(() => {
    if (isPromotionsRoute) openOnlyDropdown("promotions");
  }, [isPromotionsRoute, openOnlyDropdown]);

  // 🔴 Mobile එකේදී වෙනත් පිටුවකට ගියාම Sidebar එක Auto Close වෙන්න
  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname, location.search, setIsOpen]);

  // ✅ Menu config
  const menuItems = [
    {
      name: "Dashboard",
      icon: DashboardIcon,
      path: "/dashboard",
      permission: "VIEW_DASHBOARD",
    },
    {
      name: "POS",
      icon: PosIcon,
      path: "/pos",
      permission: "ACCESS_POS",
    },
    // 🟢 අලුතින් එකතු කළ Sales Menu එක (POS එකට යටින්)
    {
      name: "Sales",
      icon: SalesIcon,
      path: "/sales",
      permission: "VIEW_SALES", // ගැලපෙන permission එකක් දෙන්න
      type: "dropdown-sales",
    },
    {
      name: "Promotions",
      icon: PromotionsIcon,
      path: "/promotions",
      permission: "MANAGE_PROMOTIONS",
      type: "dropdown-promotions",
    },
    {
      name: "Loyalty",
      icon: LoyaltyIcon,
      path: "/loyalty",
      permission: "MANAGE_LOYALTY",
    },
    {
      name: "Items",
      icon: ItemsIcon,
      path: "/items",
      permission: "VIEW_ITEMS",
      type: "dropdown-items",
    },
    {
      name: "Customers",
      icon: CustomersIcon,
      path: "/customers",
      permission: "MANAGE_CUSTOMERS",
      type: "dropdown-customers",
    },
    {
      name: "Warranties",
      icon: WarrantiesIcon,
      path: "/warranties",
      permission: "VIEW_WARRANTIES",
      type: "dropdown-warranties",
    },
    {
      name: "Suppliers",
      icon: SuppliersIcon,
      path: "/suppliers",
      permission: "VIEW_SUPPLIERS",
      type: "dropdown-suppliers",
    },
    {
      name: "Shifts",
      icon: ShiftsIcon,
      path: "/shifts",
      permission: "MANAGE_SHIFTS",
      type: "dropdown-shifts"
    },
    {
      name: "Expenses",
      icon: ExpensesIcon,
      path: "/expenses",
      permission: "VIEW_EXPENSES",
      type: "dropdown-expenses",
    },
    {
      name: "Cash Drops",
      icon: CashDropsIcon,
      path: "/cash-drops",
      permission: "VIEW_CASH_DROPS",
      type: "dropdown-cashdrops",
    },
    {
      name: "Stock",
      icon: StockIcon,
      path: "/stocks",
      permission: "VIEW_STOCK",
      type: "dropdown-stock",
    },
    {
      name: "Purchase",
      icon: PurchaseIcon,
      path: "/purchase",
      permission: "VIEW_PURCHASES",
      type: "dropdown-purchase",
    },
    {
      name: "Reports",
      icon: ReportsIcon,
      path: "/reports",
      permission: "VIEW_REPORTS",
      type: "dropdown-reports",
    },
    {
      name: "Configuration",
      icon: ConfigurationIcon,
      path: "/app-configuration",
      permission: "MANAGE_APP_CONFIGURATION",
      type: "dropdown-configuration",
    },
  ];

return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden transition-opacity"
          onClick={() => setIsOpen(false)}
        />
      )}

      <aside
        className={`${isOpen ? "shell-sidebar-enter" : ""} always-dark fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[rgb(var(--c-sidebar))] text-white shadow-2xl transform transition-all duration-300 ease-in-out lg:static
        ${isOpen ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0 ${isDesktopCollapsed ? "lg:w-[72px] lg:min-w-[72px]" : "lg:w-64"}`}
      >
        <div
          className={`border-b border-slate-800 ${isDesktopCollapsed ? "cursor-pointer px-3 py-5" : "p-6"}`}
          onClick={isDesktopCollapsed ? handleSidebarOpen : undefined}
          role={isDesktopCollapsed ? "button" : undefined}
          tabIndex={isDesktopCollapsed ? 0 : undefined}
          onKeyDown={
            isDesktopCollapsed
              ? (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleSidebarOpen();
                  }
                }
              : undefined
          }
        >
          <div className="flex items-start justify-between">
            <div className="min-w-0">
              <div className={`flex items-center ${isDesktopCollapsed ? "justify-center" : "gap-3"}`}>
                {/* The mark's cyan strokes read directly on the near-black sidebar;
                    no tile, no filter (brightness(0) invert(1) flattened the cyan to white). */}
                <img
                  src={BRAND_MARK}
                  alt={`${BRAND_NAME} mark`}
                  className="sidebar-logo-spin h-12 w-12 shrink-0 object-contain"
                />
              {!isDesktopCollapsed ? (
                <img
                  src={BRAND_WORDMARK}
                  alt={BRAND_NAME}
                  className="sidebar-wordmark-invert h-12 w-auto max-w-[150px] object-contain"
                />
              ) : null}
              </div>
            </div>
            {!isDesktopCollapsed ? (
              <button
                type="button"
                aria-label="Close sidebar menu"
                onClick={handleSidebarClose}
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <X size={20} />
              </button>
            ) : null}
          </div>
        </div>

        {!isDesktopCollapsed ? (
        <nav className="custom-scrollbar-dark flex-1 overflow-y-auto p-4 space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const navDelay = `${110 + menuItems.indexOf(item) * 32}ms`;

            if (
              item.type !== "dropdown-items" &&
              item.type !== "dropdown-customers" &&
              item.type !== "dropdown-stock" &&
              item.type !== "dropdown-shifts" &&
              item.type !== "dropdown-purchase" &&
              item.type !== "dropdown-expenses" &&
              item.type !== "dropdown-cashdrops" &&
              item.type !== "dropdown-sales" &&
              item.type !== "dropdown-promotions" &&
              item.type !== "dropdown-reports" &&
              item.type !== "dropdown-warranties" &&
              item.type !== "dropdown-configuration"
            ) {
              if (!hasPermission(user, item.permission)) return null;
              // Note: modules the shop has NOT bought are deliberately still listed,
              // hiding them means nobody ever discovers the feature, and this nav is the
              // only place they would. They render locked and open an explanation.
              if (item.path === "/reports" && !canUseFeature("ADVANCED_REPORTS")) return null;
              if (item.path === "/expenses" && !canUseFeature("FINANCIALS")) return null;
              if (item.path === "/cash-drops" && !canUseFeature("FINANCIALS")) return null;
              if (item.path === "/users" && !canUseFeature("USER_MANAGEMENT")) return null;
            }

            // =========================
            // Promotions Dropdown
            // =========================
            if (item.type === "dropdown-promotions") {
              if (!hasPermission(user, "MANAGE_PROMOTIONS")) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("promotions", openPromotions, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isPromotionsRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Promotions")}</span>
                    </div>
                    {openPromotions ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openPromotions && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      <NavLink
                        to="/promotions"
                        end
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        {t("Campaigns")}
                      </NavLink>
                      {hasPermission(user, "VIEW_PROMOTION_HISTORY") && (
                        <NavLink
                          to="/promotions/history"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Promotion History")}
                        </NavLink>
                      )}
                      {hasPermission(user, "MANAGE_CUSTOMER_SEGMENTS") && (
                        <NavLink
                          to="/promotions/segments"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Customer Segments")}
                        </NavLink>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // =========================
            // 🟢 Sales Dropdown
            // =========================
            if (item.type === "dropdown-sales") {
              const canSeeSalesMenu = hasPermission(user, "VIEW_SALES") || hasPermission(user, "VIEW_OFFLINE_SALES_QUEUE"); // Permission එක check කරන්න

              if (!canSeeSalesMenu) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("sales", openSales, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isSalesRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Sales")}</span>
                    </div>
                    {openSales ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openSales && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {hasPermission(user, "VIEW_SALES") && (
                        <NavLink
                          to="/sales"
                          end
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Sales History")}
                        </NavLink>
                      )}
                      {hasPermission(user, "VIEW_OFFLINE_SALES_QUEUE") && (
                        <NavLink
                          to="/offline-sales"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Offline Queue")}
                        </NavLink>
                      )}
                      
                      {/* ඔබට Sales Return වගේ වෙනත් ලින්ක් තියෙනවා නම් මෙතනින් එකතු කරන්න පුළුවන් */}
                      
                    </div>
                  )}
                </div>
              );
            }

            if (item.type === "dropdown-reports") {
              const canSeeAnyReport = [
                "VIEW_REPORTS",
                "VIEW_SALES_REPORTS",
                "VIEW_FINANCIAL_REPORTS",
                "VIEW_INVENTORY_REPORTS",
                "VIEW_CUSTOMER_REPORTS",
                "VIEW_SUPPLIER_REPORTS",
                "VIEW_EXCEPTION_REPORTS",
                "VIEW_SHIFT_SUMMARY_REPORT",
                "VIEW_RETURNS_REPORTS",
              ].some((permission) => hasPermission(user, permission));
              if (!canSeeAnyReport || !canUseFeature("ADVANCED_REPORTS")) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("reports", openReports, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isReportsRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Reports")}</span>
                    </div>
                    {openReports ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openReports && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {canOpenReportLink("/reports/sales", "VIEW_REPORTS") && <NavLink
                        to="/reports"
                        end
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Basic Reports
                      </NavLink>}
                      {canOpenReportLink("/reports/sales", "VIEW_SALES_REPORTS") && <NavLink
                        to="/reports/sales"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Sales Reports
                      </NavLink>}
                      {canOpenReportLink("/reports/products", "VIEW_SALES_REPORTS") && <NavLink
                        to="/reports/products"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Product Reports
                      </NavLink>}
                      {canOpenReportLink("/reports/inventory", "VIEW_INVENTORY_REPORTS") && <NavLink
                        to="/reports/inventory"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Inventory Valuation
                      </NavLink>}
                      {canOpenReportLink("/reports/stock-health", "VIEW_INVENTORY_REPORTS") && <NavLink
                        to="/reports/stock-health"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Stock Health
                      </NavLink>}
                      {canOpenReportLink("/reports/expired-stock", "VIEW_INVENTORY_REPORTS") && <NavLink
                        to="/reports/expired-stock"
                        className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}
                      >
                        Expired Stock
                      </NavLink>}
                      {canOpenReportLink("/reports/forecast", "VIEW_INVENTORY_REPORTS") && <NavLink
                        to="/reports/forecast"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Forecast & Reorder
                      </NavLink>}
                      {hasPermission(user, "MANAGE_REORDER_PLANS") && canOpenPath("/reports/procurement-planning") && <NavLink
                        to="/reports/procurement-planning"
                        className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}
                      >
                        Procurement Planning
                      </NavLink>}
                      {canOpenReportLink("/reports/shifts", "VIEW_SHIFT_SUMMARY_REPORT") && <NavLink
                        to="/reports/shifts"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Shift / Z Reports
                      </NavLink>}
                      {canOpenReportLink("/reports/cash-flow", "VIEW_FINANCIAL_REPORTS") && <NavLink to="/reports/cash-flow" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Cash Flow
                      </NavLink>}
                      {canOpenReportLink("/reports/profit-loss", "VIEW_FINANCIAL_REPORTS") && <NavLink to="/reports/profit-loss" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Profit &amp; Loss
                      </NavLink>}
                      {canOpenReportLink("/reports/credit-aging", "VIEW_FINANCIAL_REPORTS") && <NavLink to="/reports/credit-aging" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Credit Aging
                      </NavLink>}
                      {canOpenReportLink("/reports/supplier-payables", "VIEW_FINANCIAL_REPORTS") && <NavLink to="/reports/supplier-payables" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Supplier Payables
                      </NavLink>}
                      {canOpenReportLink("/reports/stock-movement", "VIEW_INVENTORY_REPORTS") && <NavLink to="/reports/stock-movement" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Stock Movement
                      </NavLink>}
                      {canOpenReportLink("/reports/stock-transfers", "VIEW_INVENTORY_REPORTS") && <NavLink to="/reports/stock-transfers" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Stock Transfers
                      </NavLink>}
                      {canOpenReportLink("/reports/customer-behavior", "VIEW_CUSTOMER_REPORTS") && <NavLink to="/reports/customer-behavior" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Customer Behavior
                      </NavLink>}
                      {canOpenReportLink("/reports/performance-comparison", "VIEW_SALES_REPORTS") && <NavLink to="/reports/performance-comparison" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Cashier / Branch
                      </NavLink>}
                      {canOpenReportLink("/reports/commercial-intelligence", "VIEW_SALES_REPORTS") && <NavLink to="/reports/commercial-intelligence" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Promotions / Warranty
                      </NavLink>}
                      {canOpenReportLink("/reports/exceptions", "VIEW_EXCEPTION_REPORTS") && <NavLink to="/reports/exceptions" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        Exception Center
                      </NavLink>}
                      {canOpenReportLink("/reports/purchases", "VIEW_INVENTORY_REPORTS") && <NavLink to="/reports/purchases" className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}>
                        GRN / Purchases
                      </NavLink>}
                      {canOpenReportLink("/reports/customers", "VIEW_CUSTOMER_REPORTS") && <NavLink
                        to="/reports/customers"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Customer Reports
                      </NavLink>}
                      {canOpenReportLink("/reports/suppliers", "VIEW_SUPPLIER_REPORTS") && <NavLink
                        to="/reports/suppliers"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Supplier Reports
                      </NavLink>}
                      {canOpenReportLink("/reports/returns", "VIEW_RETURNS_REPORTS") && hasPlanFeature(user?.planName, "RETURNS_REPORTS") && (
                        <NavLink
                          to="/reports/returns"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          Returns Reports
                        </NavLink>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            if (item.type === "dropdown-warranties") {
              if (!hasPermission(user, "VIEW_WARRANTIES")) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("warranties", openWarranties, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isWarrantyRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">Warranties</span>
                    </div>
                    {openWarranties ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openWarranties && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      <NavLink
                        to="/warranties"
                        end
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Warranty List
                      </NavLink>
                      <NavLink
                        to="/warranties/claims"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        Claims Queue
                      </NavLink>
                    </div>
                  )}
                </div>
              );
            }

            if (item.type === "dropdown-configuration") {
              const canSeeConfigurationMenu =
                hasPermission(user, "MANAGE_APP_CONFIGURATION") ||
                hasPermission(user, "MANAGE_RECEIPT_SETTINGS") ||
                hasPermission(user, "MANAGE_BRANCHES") ||
                hasPermission(user, "MANAGE_DINING_TABLES") ||
                hasPermission(user, "MANAGE_USERS") ||
                hasPermission(user, "roles.read") ||
                hasPermission(user, "VIEW_WARRANTY_TEMPLATES") ||
                hasPermission(user, "MANAGE_PAYMENT_METHODS");

              if (!canSeeConfigurationMenu) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("configuration", openConfiguration, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isConfigurationRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Configuration")}</span>
                    </div>
                    {openConfiguration ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openConfiguration && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                        {hasPermission(user, "MANAGE_APP_CONFIGURATION") && (
                          <NavLink
                            to="/app-configuration"
                            end
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("App Configuration")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_BRANCHES") && (
                        <NavLink
                          to="/branches"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Branches")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_USERS") && canUseFeature("USER_MANAGEMENT") && (
                        <NavLink
                          to="/users"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Users")}
                        </NavLink>
                      )}

                      {hasPermission(user, "roles.read") && canOpenPath("/roles") && (
                        <NavLink
                          to="/roles"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Roles")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_RECEIPT_SETTINGS") && (
                        <NavLink
                          to="/receipt-settings"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Receipt Design")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_PAYMENT_METHODS") && (
                        <NavLink
                          to="/settings/payment-methods"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Payment Methods")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_APP_CONFIGURATION") && canOpenPath("/settings/cash-denominations") && (
                        <NavLink
                          to="/settings/cash-denominations"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Cash Denominations")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_DINING_TABLES") &&
                        canUseFeature("DINING_TABLES") &&
                        configuration.tableManagementEnabled && (
                          <NavLink
                            to="/dining-tables"
                            className={({ isActive }) =>
                              `block px-3 py-2 rounded-lg text-sm transition-colors ${
                                isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                              }`
                            }
                          >
                            {t("Table Management")}
                          </NavLink>
                        )}

                      {hasPermission(user, "VIEW_WARRANTY_TEMPLATES") && (
                        <NavLink
                          to="/warranties/settings"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Warranty Settings")}
                        </NavLink>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // =========================
            // ✅ Items dropdown
            // =========================
            if (item.type === "dropdown-items") {
              const canSeeItemsMenu =
                hasPermission(user, "VIEW_ITEMS") ||
                hasPermission(user, "MANAGE_ITEMS") ||
                hasPermission(user, "MANAGE_CATEGORIES");

              if (!canSeeItemsMenu) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("items", openItems, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${isItemsRoute
                        ? "sidebar-group-active"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Items")}</span>
                    </div>
                    {openItems ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openItems && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {hasPermission(user, "VIEW_ITEMS") && (
                        <NavLink
                          to="/items"
                          end
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Item List")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_CATEGORIES") && canOpenPath("/items/categories") && (
                        <NavLink
                          to="/items/categories"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Categories")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_ITEMS") && (
                        <NavLink
                          to="/items/new"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Add Item")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_ITEMS") && canUseFeature("BULK_ITEMS") && (
                        <NavLink
                          to="/items/bulk-add"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Bulk Add Items")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_ITEMS") && canUseFeature("BULK_ITEMS") && (
                        <NavLink
                          to="/items/import-excel"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Excel Import")}
                        </NavLink>
                      )}

                      {hasPermission(user, "VIEW_ITEMS") && canUseFeature("BARCODE_PRINT") && (
                        <NavLink
                          to="/items/print-barcodes"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Print Barcodes")}
                        </NavLink>
                      )}

                      {isEditingItem && (
                        <div className="block px-3 py-2 rounded-lg text-sm bg-slate-800 text-white">
                          {t("Edit Item")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // =========================
            // ✅ Customers dropdown 
            // =========================
            if (item.type === "dropdown-customers") {
              const canSeeCustomersMenu = hasPermission(user, "MANAGE_CUSTOMERS");
              if (!canSeeCustomersMenu) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("customers", openCustomers, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${isCustomersRoute
                        ? "sidebar-group-active"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Customers")}</span>
                    </div>
                    {openCustomers ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openCustomers && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {hasPermission(user, "MANAGE_CUSTOMERS") && (
                        <NavLink
                          to="/customers"
                          end
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Customer List")}
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_CUSTOMERS") && (
                        <NavLink
                          to="/customers/new"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Add Customer")}
                        </NavLink>
                      )}

                      {isViewingCustomer && (
                        <div className="block px-3 py-2 rounded-lg text-sm bg-slate-800 text-white">
                          {t("View Customer")}
                        </div>
                      )}

                      {isEditingCustomer && (
                        <div className="block px-3 py-2 rounded-lg text-sm bg-slate-800 text-white">
                          {t("Edit Customer")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // =========================
            // ✅ Shifts dropdown
            // =========================
            if (item.type === "dropdown-suppliers") {
              if (!canUseFeature("PURCHASES")) return null;
              const canSeeSuppliersMenu =
                hasPermission(user, "VIEW_SUPPLIERS") ||
                hasPermission(user, "MANAGE_SUPPLIERS");

              if (!canSeeSuppliersMenu) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("suppliers", openSuppliers, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${isSuppliersRoute
                        ? "sidebar-group-active"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">Suppliers</span>
                    </div>
                    {openSuppliers ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openSuppliers && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {hasPermission(user, "VIEW_SUPPLIERS") && (
                        <NavLink
                          to="/suppliers"
                          end
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          Supplier List
                        </NavLink>
                      )}

                      {hasPermission(user, "MANAGE_SUPPLIERS") && (
                        <NavLink
                          to="/suppliers/new"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          Add Supplier
                        </NavLink>
                      )}

                      {isViewingSupplier && (
                        <div className="block px-3 py-2 rounded-lg text-sm bg-slate-800 text-white">
                          View Supplier
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            if (item.type === "dropdown-shifts") {
              if (!hasPermission(user, "MANAGE_SHIFTS")) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("shifts", openShifts, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isShiftsRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Shifts")}</span>
                    </div>
                    {openShifts ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openShifts && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {hasPermission(user, "MANAGE_SHIFTS") && (<NavLink
                        to="/shifts"
                        end
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        {t("Active Shift")}
                      </NavLink>)}
                      {hasPermission(user, "MANAGE_SHIFTS_HISTORY") && canUseFeature("SHIFT_HISTORY") && (<NavLink
                        to="/shifts/history"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        {t("Shift History")}
                      </NavLink>)}
                    </div>
                  )}
                </div>
              );
            }

            // =========================
            // ✅ Stock dropdown
            // =========================
            if (item.type === "dropdown-expenses") {
              if (!hasPermission(user, "VIEW_EXPENSES") || !canUseFeature("FINANCIALS")) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("expenses", openExpenses, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isExpensesRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Expenses")}</span>
                    </div>
                    {openExpenses ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openExpenses && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      <NavLink
                        to="/expenses"
                        end
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        {t("Expense List")}
                      </NavLink>
                      {hasPermission(user, "VIEW_EXPENSE_TYPES") && <NavLink
                        to="/expenses/settings"
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        {t("Manage")}
                      </NavLink>}
                    </div>
                  )}
                </div>
              );
            }

            if (item.type === "dropdown-cashdrops") {
              if (!hasPermission(user, "VIEW_CASH_DROPS") || !canUseFeature("FINANCIALS")) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("cashdrops", openCashDrops, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${
                      isCashDropsRoute ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Cash Drops")}</span>
                    </div>
                    {openCashDrops ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openCashDrops && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      <NavLink
                        to="/cash-drops"
                        end
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`
                        }
                      >
                        {t("Drop List")}
                      </NavLink>
                      {hasPermission(user, "ADMINISTER_BANK_ACCOUNTS") && (
                        <NavLink
                          to="/cash-drops/bank-accounts"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${
                              isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Bank Accounts")}
                        </NavLink>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            if (item.type === "dropdown-stock") {
              if (!canUseFeature("STOCK_LEVELS")) return null;
              const canSeeStockMenu =
                hasPermission(user, "VIEW_STOCK") ||
                hasPermission(user, "ADJUST_STOCK") ||
                hasPermission(user, "PROCESS_STOCK") ||
                hasPermission(user, "TRANSFER_STOCK");

              if (!canSeeStockMenu) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("stock", openStock, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${isStockRoute
                        ? "sidebar-group-active"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Stock")}</span>
                    </div>
                    {openStock ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openStock && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {hasPermission(user, "VIEW_STOCK") && (
                        <NavLink
                          to="/stock"
                          end
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Stock List")}
                        </NavLink>
                      )}

                      {hasPermission(user, "ADJUST_STOCK") && (
                        <NavLink
                          to="/stock/adjustments"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Adjustments")}
                        </NavLink>
                      )}

                      {hasPermission(user, "PROCESS_STOCK") && canOpenPath("/stock/processing") !== false && (
                        <NavLink
                          to="/stock/processing"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          Processing
                        </NavLink>
                      )}

                      {hasPermission(user, "TRANSFER_STOCK") && canUseFeature("STOCK_TRANSFERS") && (
                        <NavLink
                          to="/stock/transfers"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Transfers")}
                        </NavLink>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // =========================
            // ✅ Purchase dropdown
            // =========================
            if (item.type === "dropdown-purchase") {
              if (!canUseFeature("PURCHASES")) return null;
              const canSeePurchaseMenu =
                hasPermission(user, "VIEW_PURCHASES") ||
                hasPermission(user, "NEW_PURCHASE");

              if (!canSeePurchaseMenu) return null;

              return (
                <div key={item.path} className="shell-nav-item-enter space-y-1" style={{ animationDelay: navDelay }}>
                  <button
                    onClick={(event) => toggleDropdown("purchase", openPurchase, event.currentTarget)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg transition-colors ${isPurchaseRoute
                        ? "sidebar-group-active"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={20} />
                      <span className="font-medium">{t("Purchase")}</span>
                    </div>
                    {openPurchase ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </button>

                  {openPurchase && (
                    <div className="ml-8 space-y-1 border-l border-slate-800 pl-3">
                      {hasPermission(user, "VIEW_PURCHASES") && (
                        <NavLink
                          to="/purchases"
                          end
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Purchase List")}
                        </NavLink>
                      )}

                      {hasPermission(user, "NEW_PURCHASE") && (
                        <NavLink
                          to="/purchases/new"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("New Purchase")}
                        </NavLink>
                      )}

                      {hasPermission(user, "NEW_PURCHASE") && (
                        <NavLink
                          to="/purchases/import-excel"
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                              ? "bg-slate-800 text-white"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`
                          }
                        >
                          {t("Import from Excel")}
                        </NavLink>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // ✅ normal item, locked ones render dimmed and explain themselves
            if (!canOpenPath(item.path)) {
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => setLockedModule(moduleForPath(item.path))}
                  style={{ animationDelay: navDelay }}
                  className="shell-nav-item-enter group flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-500 transition-colors hover:bg-slate-800/60 hover:text-slate-300"
                >
                  <Icon size={20} />
                  <span className="flex-1 text-left font-medium">{t(item.name)}</span>
                  <Lock size={14} className="text-slate-600 group-hover:text-warning" />
                </button>
              );
            }

            return (
              <NavLink
                key={item.path}
                to={item.path}
                style={{ animationDelay: navDelay }}
                className={({ isActive }) =>
                  `shell-nav-item-enter flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${isActive
                    ? "sidebar-group-active"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`
                }
              >
                <Icon size={20} />
                <span className="font-medium">{t(item.name)}</span>
              </NavLink>
            );
          })}
        </nav>
        ) : (
          // The rail. Each top-level entry as its icon alone - the same permission and
          // module rules as the full list, so nothing appears here that would not appear
          // there. A page navigates; a group opens the sidebar with that group expanded,
          // because its children have nowhere to go at 72px wide.
          <nav
            className="custom-scrollbar-dark flex-1 overflow-y-auto px-2 py-3 space-y-1"
            aria-label="Main menu, collapsed"
          >
            {menuItems.map((item) => {
              const Icon = item.icon;
              if (!hasPermission(user, item.permission)) return null;
              if (item.path === "/users" && !canUseFeature("USER_MANAGEMENT")) return null;
              const label = t(item.name);
              const groupKey = item.type?.startsWith("dropdown-")
                ? item.type.slice("dropdown-".length)
                : null;
              const here = location.pathname;
              const active = here === item.path || here.startsWith(`${item.path}/`)
                || (groupKey === "purchase" && here.startsWith("/purchases"));
              const railClass = "flex h-11 w-full items-center justify-center rounded-lg transition-colors";
              const tone = active
                ? "sidebar-group-active"
                : "text-slate-300 hover:bg-slate-800 hover:text-white";

              if (groupKey) {
                return (
                  <button
                    key={item.path}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => {
                      handleSidebarOpen();
                      openOnlyDropdown(groupKey);
                    }}
                    className={`${railClass} ${tone}`}
                  >
                    <Icon size={20} />
                  </button>
                );
              }

              if (!canOpenPath(item.path)) {
                return (
                  <button
                    key={item.path}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => setLockedModule(moduleForPath(item.path))}
                    className={`${railClass} text-slate-500 hover:bg-slate-800/60 hover:text-slate-300`}
                  >
                    <Icon size={20} />
                  </button>
                );
              }

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  title={label}
                  aria-label={label}
                  className={({ isActive }) =>
                    `${railClass} ${isActive ? "sidebar-group-active" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`
                  }
                >
                  <Icon size={20} />
                </NavLink>
              );
            })}
          </nav>
        )}

        {!isDesktopCollapsed ? (
        <div className="page-section-enter border-t border-slate-800 p-4" style={{ animationDelay: '520ms' }}>
          <NavLink
            to="/version-history"
            className={({ isActive }) =>
              `mb-3 flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`
            }
          >
            <span className="flex items-center gap-2">
              <History size={16} />
              {t("Version History")}
            </span>
            <span className="text-xs text-slate-400">v{APP_VERSION}</span>
          </NavLink>
          <div className="text-xs text-slate-400">
            {t(user?.branchId ? `Branch: #${user.branchId}` : "All Branches")}
          </div>
        </div>
        ) : null}
      </aside>

      <LockedFeatureDialog
        moduleKey={lockedModule}
        open={Boolean(lockedModule)}
        onClose={() => setLockedModule(null)}
      />
    </>
  );
};

export default Sidebar;
