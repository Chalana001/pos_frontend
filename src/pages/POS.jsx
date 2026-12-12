import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { toast } from "react-hot-toast";
import { Search, ChefHat, Lock, ShoppingBag, UtensilsCrossed, Save, RefreshCw, AlertTriangle, ChevronLeft, ChevronRight, Printer, WifiOff, ArrowLeft } from "lucide-react";
import { forgetServerReachable, isServerReachable, markServerReachable } from "../utils/serverReachability";
import { useKeyboard } from "../hooks/useKeyboard";
import { useSearchOnType } from "../hooks/useSearchOnType";
import { itemsAPI } from "../api/items.api";
import { ordersAPI } from "../api/orders.api";
import { promotionsAPI } from "../api/promotions.api";
import { previewOffline } from "../offline/offlinePricing";
import { shiftsAPI } from "../api/shifts.api";
import { diningTablesAPI } from "../api/diningTables.api";
import { pendingOrdersAPI } from "../api/pendingOrders.api";
import { warrantyTemplatesAPI } from "../api/warrantyTemplates.api";
import Cart from "../components/pos/Cart";
import CustomerSelect from "../components/pos/CustomerSelect";
import CheckoutOverlay, { salePaymentMethods, saleDocumentTypes } from "../components/pos/CheckoutOverlay";
import MobileCartBar from "../components/pos/MobileCartBar";
import usePaymentMethods from "../hooks/usePaymentMethods";
import BatchSelectModal from "../components/pos/BatchSelectModal";
import { formatCurrency, localDateTimeStamp } from "../utils/formatters";
import { ORDER_TYPES, DISCOUNT_TYPES, ItemType, SALE_MODES } from "../utils/constants";
import { useAuth } from "../context/AuthContext";
import { useBranch } from "../context/BranchContext";
import { useAppConfiguration } from "../context/AppConfigurationContext";
import { hasPermission } from "../utils/permissions";
import LoadingSpinner from "../components/common/LoadingSpinner";
import Button from "../components/common/Button";
import Modal from "../components/common/Modal";
import ReceiptPrinter from "../components/pos/ReceiptPrinter";
import KotPrinter from "../components/pos/KotPrinter";
import InvoicePrinter from "../components/pos/InvoicePrinter";
import { receiptSettingsAPI } from "../api/receiptSettings.api";
import { PRINT_TEMPLATE_TYPES } from "../utils/receiptSettings";
import PanelResizeHandle from "../components/common/PanelResizeHandle";
import ErrorBoundary from "../components/common/ErrorBoundary";
import { BRAND_NAME_UPPER } from "../utils/branding";
import { describeScaleBarcode, parseScalePrefixes, resolveScaleSale } from "../utils/scaleBarcode";
import { getConfigurableFeatureAvailability, hasPlanFeature } from "../utils/subscriptionFeatures";
import { getModuleState } from "../utils/moduleAccess";
import ConfirmDialog from "../components/common/ConfirmDialog";
import {
  STOCK_BASE_UNITS_PER_UNIT,
  baseToDisplayQuantity,
  formatDisplayStockQuantity,
  formatStockQuantity,
  isBaseScaledStockItem,
  isMeasuredStockItem,
} from "../utils/stockQuantity";
import {
  addOfflineSale,
  applyOfflineStockUsage,
  cacheItemsForBranch,
  cacheReceiptSettings,
  getCachedItemsForBranch,
  cachePromotionBundle,
  getPromotionBundle,
  getCachedReceiptSettings,
  getFreeLocalSalesSummary,
  getOfflineQueuePressure,
  nextOfflineInvoiceNo,
  OFFLINE_EVENTS,
} from "../offline/db";

const isMeasuredItem = (item) =>
  isMeasuredStockItem(item);

const isUnlimitedStockItem = (item) =>
  item?.itemType === ItemType.SERVICE || item?.itemType === ItemType.RECIPE || item?.stockUnmanaged === true;

const isBatchlessItem = (item) =>
  item?.itemType === ItemType.SERVICE || item?.itemType === ItemType.RECIPE;

const toBaseQuantity = (quantity, unit, measuredItem = false) => {
  const numeric = Number(quantity);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  if (!measuredItem) {
    return numeric;
  }
  const normalizedUnit = String(unit || "").toUpperCase();
  return normalizedUnit === "KG" || normalizedUnit === "L" || normalizedUnit === "PCS"
    ? numeric * STOCK_BASE_UNITS_PER_UNIT
    : numeric;
};

const fromBaseQuantity = (baseQuantity, unit, measuredItem = false) => {
  const numeric = Number(baseQuantity);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  if (!measuredItem) {
    return numeric;
  }
  const normalizedUnit = String(unit || "").toUpperCase();
  return normalizedUnit === "KG" || normalizedUnit === "L" || normalizedUnit === "PCS"
    ? numeric / STOCK_BASE_UNITS_PER_UNIT
    : numeric;
};

const getMeasuredStep = (unit) => (String(unit || "").toUpperCase() === "G" || String(unit || "").toUpperCase() === "ML" ? 100 : 0.1);

const getInitialMeasuredQuantity = (unit) => (String(unit || "").toUpperCase() === "G" || String(unit || "").toUpperCase() === "ML" ? 100 : 1);

const getPerSmallUnitPrice = (configuredPrice, measuredItem = false) => {
  const numeric = Number(configuredPrice);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return measuredItem ? numeric / STOCK_BASE_UNITS_PER_UNIT : numeric;
};

const formatStockDisplay = (item, batch = null) => {
  if (batch && item?.hasNegativeStock) {
    return `${formatDisplayStockQuantity(batch, 0, item)} batch (${formatDisplayStockQuantity(item, 0, item)} net)`;
  }
  return batch
    ? formatDisplayStockQuantity(batch, 0, item)
    : formatDisplayStockQuantity(item, 0, item);
};

const getApiErrorMessage = (error, fallback = "Failed") =>
  error?.response?.data?.message || error?.response?.data?.detail || fallback;

const isStockOverrideRequiredError = (error) =>
  error?.response?.data?.code === "STOCK_OVERRIDE_REQUIRED";

const getStockOverrideShortages = (error) => {
  const shortages = Array.isArray(error?.response?.data?.shortages) ? error.response.data.shortages : [];
  return shortages.map((shortage) => {
    const itemLabel = shortage.itemName && shortage.stockItemName && shortage.itemName !== shortage.stockItemName
      ? `${shortage.itemName} / ${shortage.stockItemName}`
      : (shortage.stockItemName || shortage.itemName || "Item");
    const unit = shortage.unit || "PCS";
    const baseScaledStockItem = ["PCS", "KG", "L"].includes(String(unit).toUpperCase());
    return {
      itemLabel,
      unit,
      requiredQuantity: baseScaledStockItem
        ? baseToDisplayQuantity(shortage.requiredQuantity || 0)
        : shortage.requiredQuantity,
      availableQuantity: baseScaledStockItem
        ? baseToDisplayQuantity(shortage.availableQuantity || 0)
        : shortage.availableQuantity,
    };
  });
};

const canRoleConfirmStockOverride = (user, configuration = {}) => {
  const role = user?.role;
  if (role === "SUPER_ADMIN") return true;

  const hasAuthorizationContract = Array.isArray(user?.authorization?.effectivePermissionKeys);
  const hasOverridePermission = hasPermission(user, "OVERRIDE_STOCK");
  if (!hasOverridePermission) return false;
  if (role === "CUSTOM") return hasAuthorizationContract;
  if (role === "ADMIN") return configuration.adminStockOverrideAllowed !== false;
  if (role === "MANAGER") return configuration.managerStockOverrideAllowed !== false;
  if (role === "CASHIER") return configuration.cashierStockOverrideAllowed === true;
  return false;
};

const canRoleAddWarranty = (user, configuration = {}) => {
  if (configuration.warrantyEnabled === false) return false;
  const role = user?.role;
  if (role === "SUPER_ADMIN") return true;

  const hasAuthorizationContract = Array.isArray(user?.authorization?.effectivePermissionKeys);
  const hasWarrantyPermission = hasPermission(user, "APPLY_WARRANTY");
  if (!hasWarrantyPermission) return false;
  if (role === "CUSTOM") return hasAuthorizationContract;
  if (role === "ADMIN") return configuration.adminWarrantyAllowed !== false;
  if (role === "MANAGER") return configuration.managerWarrantyAllowed !== false;
  if (role === "CASHIER") return configuration.cashierWarrantyAllowed === true;
  return false;
};

const CART_MODES = {
  ONLINE: "ONLINE",
  QUEUE: "QUEUE",
};

const getCartDraftKey = (userId, branchId, saleMode, quickSaleSlot = 1) => {
  if (!userId || !branchId) return null;
  const baseKey = `pos-active-cart-v1:${userId}:${branchId}`;
  return saleMode === SALE_MODES.TAKEAWAY ? `${baseKey}:quick-sale-slot:${quickSaleSlot}` : null;
};

const getLegacyCartDraftKey = (userId, branchId) =>
  userId && branchId ? `pos-active-cart-v1:${userId}:${branchId}` : null;

/**
 * Tiles drawn per step. Four to five per row, so this is roughly three screenfuls: enough
 * that the grid rarely grows while the cashier is looking at it, small enough that eight
 * thousand items cost the same first paint as eighty.
 */
const ITEM_PAGE_SIZE = 60;

/**
 * What to tell a cashier when a scan found nothing. A label that decoded names the item
 * code it decoded to, which is the one fact that says whether to look at the item or at the
 * scale settings; anything else carries the stable E-series debug id (E0/E1/E2/E4/E5/E10-E14)
 * so a truncated scan, a wrong scale layout and a genuinely missing item stop sharing
 * one "Item not found!" message.
 */
const POS_SCAN_DEBUG = true;

const truncateScanned = (value, max = 24) => {
  const text = String(value ?? "");
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

const logScanDebug = (code, detail = {}) => {
  if (!POS_SCAN_DEBUG) return;
  try {
    // eslint-disable-next-line no-console
    console.info(`[pos-scan ${code}]`, detail);
  } catch {
    /* logging must never break a sale */
  }
};

const scaleNotFoundMessage = (decoded) =>
  decoded?.ok
    ? `Scale label read as item code '${decoded.itemCode}', but no item carries that barcode (E6)`
    : "Item not found!";

/**
 * Turns a failed describeScaleBarcode result into a cashier toast that names the
 * scanned text, so a truncated scan reads differently from a wrong scale layout.
 */
const scaleDecodeErrorMessage = (decoded, query) => {
  const scanned = truncateScanned(query);
  switch (decoded?.code) {
    case "E1":
      return `Scale label needs ${decoded.expectedLength} chars, got ${decoded.actualLength}: "${scanned}" (E1)`;
    case "E2":
      return `Prefix "${decoded.prefix}" not accepted (${(decoded.allowedPrefixes || []).join(", ")}). Got "${scanned}" (E2)`;
    case "E3":
      return `Check digit should be ${decoded.expectedCheckDigit}, label has "${decoded.checkDigit}" (E3)`;
    case "E4":
      return `Weight part "${decoded.valueDigits}" must be digits. Got "${scanned}" (E4)`;
    case "E5":
      return `Scale reading is OFF for this branch. Got "${scanned}" (E5)`;
    default:
      return decoded?.reason ? `${decoded.reason} Got "${scanned}"` : `Item not found! Got "${scanned}"`;
  }
};

/**
 * Name, alt name and barcode as one lower-cased string, built once when the items load.
 *
 * <p>Searching used to lower-case all three fields of every item on every keystroke -
 * twenty-four thousand throwaway strings per letter typed on an eight-thousand item shop.
 * Now a keystroke is one substring test per item.
 */
const buildSearchBlob = (item) =>
  `${item?.name || ""}\n${item?.altName || ""}\n${item?.barcode || ""}`.toLowerCase();

// ── cart panel width ──────────────────────────────────────────────────────────────────────
//
// The till's own screen decides how wide the cart should be: a shop selling weighed goods
// wants a wide cart with every line on one row, a shop scanning packets wants the grid.
// So the cap is a share of the window rather than a fixed pixel count, and the drag is
// remembered per device the way every other ResizableSplit in the app is.

const CART_PANEL_WIDTH_KEY = "pos_split_cart_panel";
const CART_PANEL_MIN_WIDTH = 360;
/** The item grid stops being usable below this, so the cart can never squeeze it further. */
const ITEM_GRID_MIN_WIDTH = 380;

const maxCartPanelWidth = () => {
  const viewport = typeof window === "undefined" ? 1280 : window.innerWidth;
  return Math.max(CART_PANEL_MIN_WIDTH, Math.min(viewport * 0.7, viewport - ITEM_GRID_MIN_WIDTH));
};

const readStoredCartPanelWidth = () => {
  try {
    const stored = Number(window.localStorage.getItem(CART_PANEL_WIDTH_KEY));
    if (Number.isFinite(stored) && stored >= CART_PANEL_MIN_WIDTH) {
      return Math.min(stored, maxCartPanelWidth());
    }
  } catch {
    /* storage unavailable, fall through to the default */
  }
  // Wide enough that a cart line fits its quantity controls on one row, which is what takes
  // a line from three rows of chrome down to two. Measured against the cart's own styles:
  // the controls stop wrapping just under 500px, so 560 clears it on any till.
  return Math.min(560, maxCartPanelWidth());
};

const POS = () => {
  const { user, isOnline, hasOnlineSession, isOfflineSession } = useAuth();
  const { selectedBranchId, branches } = useBranch();
  const { configuration } = useAppConfiguration();
  const singleCategoryMode = configuration?.categoryMode === "SINGLE_CATEGORY";
  const kotEnabled = configuration?.kotEnabled !== false;
  const printRef = useRef(null);
  const invoicePrintRef = useRef(null);
  const kotPrintRef = useRef(null);
  const kotPrintedQuantitiesRef = useRef({});
  const searchInputRef = useRef(null);
  const categoryScrollRef = useRef(null);
  const hydratedCartDraftKeysRef = useRef(new Set());
  const lastHydratedCartDraftKeyRef = useRef(null);
  const resumedHeldIdRef = useRef(null);
  const restoringCartDraftRef = useRef(false);

  const [myShift, setMyShift] = useState(null);
  const [loadingShift, setLoadingShift] = useState(true);

  const [allItems, setAllItems] = useState([]);
  // How many tiles are actually in the DOM. A shop with 8,000 items rendered all 8,000,
  // roughly eighty thousand nodes, each with its own entry animation, and the till locked
  // up for seconds on load and on every keystroke. Filtering that many is nothing; drawing
  // them is everything. So a screenful is drawn, and more follow as the cashier scrolls.
  // Searching and scanning still run over the whole filtered list, never over this window.
  const [visibleCount, setVisibleCount] = useState(ITEM_PAGE_SIZE);
  const gridScrollRef = useRef(null);
  const gridSentinelRef = useRef(null);
  const [cartItems, setCartItems] = useState([]);
  const [warrantyOptions, setWarrantyOptions] = useState([{ value: "", label: "No Warranty" }]);
  const [searchQuery, setSearchQuery] = useState("");
  useSearchOnType(setSearchQuery, searchInputRef);
  const [activeCategory, setActiveCategory] = useState("All");
  const [categories, setCategories] = useState(["All"]);
  const [categoryScroll, setCategoryScroll] = useState({ canLeft: false, canRight: false });
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [selectedBatchItem, setSelectedBatchItem] = useState(null);
  const [showMobileCart, setShowMobileCart] = useState(false);

  const [showCustomerSelect, setShowCustomerSelect] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [orderType, setOrderType] = useState(ORDER_TYPES.CASH);
  const [saleMode, setSaleMode] = useState(SALE_MODES.TAKEAWAY);
  const [quickSaleSlot, setQuickSaleSlot] = useState(1);
  const [cartMode, setCartMode] = useState(null);
  const [billDiscount, setBillDiscount] = useState(0);
  const [billPromotionPreview, setBillPromotionPreview] = useState(null);
  // One promo code per cart. Validated by the preview as it is typed, consumed only inside
  // the sale transaction, cleared with the cart.
  const [promotionCode, setPromotionCode] = useState("");
  // The promotion rules this till holds. Refreshed while online, priced from while offline,
  // without it an outage means every customer pays list price.
  const [promotionBundle, setPromotionBundle] = useState(null);
  // Points the customer is spending on this sale. The server settles them after promotions and
  // decides the amount; this is a request, not a price.
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  // Bumped after a sale so the panel refetches the balance the sale just changed.
  const [loyaltyRefreshKey, setLoyaltyRefreshKey] = useState(0);
  // What the points entered are worth in money, priced by the panel the same way the server
  // prices them. The bill on screen has to be the bill the customer pays: without this the
  // cashier reads out a total the points had not come off, takes that much cash, and the
  // server hands back change nobody counted.
  const [loyaltyDiscount, setLoyaltyDiscount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [bankReference, setBankReference] = useState("");
  // The tenant's configured payment methods (backend-driven, offline-cached).
  const { methods: paymentMethods } = usePaymentMethods();
  // Flag-driven accessors: cash-like / credit behaviour come from the method's
  // flags, falling back to the literal code while the list is still loading.
  const activePaymentConfig = paymentMethods.find((m) => m.code === paymentMethod) || null;
  const isCashLikeMethod = activePaymentConfig ? activePaymentConfig.includeInExpectedCash : paymentMethod === "CASH";
  const isCreditMethod = activePaymentConfig ? activePaymentConfig.allowsCredit : paymentMethod === "CREDIT";
  const activeReferencePolicy = activePaymentConfig?.referencePolicy || "NONE";
  const activeReferenceLabel = activePaymentConfig?.referenceLabel || "Reference";
  const [paymentError, setPaymentError] = useState("");
  const [stockOverrideDialog, setStockOverrideDialog] = useState(null);
  const [receiptSettings, setReceiptSettings] = useState(null);
  const [kotReceiptSettings, setKotReceiptSettings] = useState(null);
  // What the till prints once the sale is banked. RECEIPT (thermal slip) is the
  // default; INVOICE prints the A4 full invoice instead, not in addition.
  const [printDocumentType, setPrintDocumentType] = useState("RECEIPT");

  const [diningTables, setDiningTables] = useState([]);
  const [pendingOrders, setPendingOrders] = useState([]);
  const [selectedTableId, setSelectedTableId] = useState(null);
  const [loadingDiningState, setLoadingDiningState] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [printingKot, setPrintingKot] = useState(false);
  const [freeLocalSalesSummary, setFreeLocalSalesSummary] = useState({ count: 0, total: 0 });
  const [queuePressure, setQueuePressure] = useState({ count: 0, oldestAt: null, ageHours: 0 });
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [, setKotStateVersion] = useState(0);
  const [cartPanelWidth, setCartPanelWidth] = useState(() => readStoredCartPanelWidth());
  const [isResizingPanels, setIsResizingPanels] = useState(false);
  const resizeStateRef = useRef({ startX: 0, startWidth: 470 });
  const cartPanelRef = useRef(null);
  const resizeFrameRef = useRef(null);
  const stockOverrideResolverRef = useRef(null);
  const checkoutIdempotencyKeyRef = useRef(null);
  // Held for the life of one checkout attempt, exactly like the idempotency key above.
  // A second click must reprint the number already on the customer's receipt rather
  // than burn a new one and overwrite the queued row with it.
  const offlineInvoiceNoRef = useRef(null);

  const isAdminUser = user?.role === "ADMIN" || user?.role === "MANAGER";
  const canUseServer = isOnline && hasOnlineSession && !isOfflineSession;
  const isFreeStockUnmanagedPlan = user?.planName === "FREE" || user?.planName === "MONTHLY_DEMO";
  const isFreeLocalSalesPlan = isFreeStockUnmanagedPlan;
  const canUseDining =
    hasPlanFeature(user?.planName, "DINING_TABLES") &&
    configuration.tableManagementEnabled &&
    configuration.dineInEnabled;
  const featureAvailability = useMemo(
    () => getConfigurableFeatureAvailability(user?.planName),
    [user?.planName]
  );
  const diningUnavailableMessage = !hasPlanFeature(user?.planName, "DINING_TABLES")
    ? "Tables are not available in this package."
    : "Dine-in is disabled in app configuration.";
  const activeCartMode = cartItems.length > 0
    ? (cartMode || (canUseServer && !isFreeLocalSalesPlan ? CART_MODES.ONLINE : CART_MODES.QUEUE))
    : null;
  const queueCartActive = activeCartMode === CART_MODES.QUEUE;
  // serverUnreachable is set by a failed reachability probe at checkout. Folding it in
  // here means the POS visibly switches to queue mode after the first failure instead of
  // making every subsequent sale wait for the probe to time out again.
  const shouldUseServerForCheckout = activeCartMode
    ? activeCartMode === CART_MODES.ONLINE && canUseServer && !isFreeLocalSalesPlan && !serverUnreachable
    : canUseServer && !isFreeLocalSalesPlan && !serverUnreachable;
  const stockOverrideCanProceed =
    shouldUseServerForCheckout &&
    configuration?.stockOverrideMode !== "BLOCK" &&
    canRoleConfirmStockOverride(user, configuration);
  const canAddWarranty = canUseServer && canRoleAddWarranty(user, configuration);
  const fallbackBranchId = Number(selectedBranchId) > 0 ? Number(selectedBranchId) : (user?.branchId || null);
  const effectiveBranchId = myShift?.branchId || fallbackBranchId;
  const effectiveBranch = branches.find((branch) => Number(branch.id) === Number(effectiveBranchId)) || null;
  const canSell = !!effectiveBranchId && (isFreeLocalSalesPlan || queueCartActive || (canUseServer ? !!myShift : true));
  const cartDraftKey = getCartDraftKey(user?.userId || user?.id, effectiveBranchId, saleMode, quickSaleSlot);
  const legacyCartDraftKey = getLegacyCartDraftKey(user?.userId || user?.id, effectiveBranchId);
  const obsoleteDineInDraftKey = legacyCartDraftKey ? `${legacyCartDraftKey}:mode:dine_in` : null;
  const quickSaleSlotCount = configuration.quickSaleHeldBillsEnabled
    ? Math.min(5, Math.max(1, Number(configuration.quickSaleHeldBillsMax) || 5))
    : 1;

  const pendingOrdersByTable = useMemo(
    () => Object.fromEntries((pendingOrders || []).map((pendingOrder) => [Number(pendingOrder.tableId), pendingOrder])),
    [pendingOrders]
  );

  const selectedTable = useMemo(
    () => diningTables.find((table) => Number(table.id) === Number(selectedTableId)) || null,
    [diningTables, selectedTableId]
  );

  const isConfiguredItemTypeVisible = (item) => {
    if (item.itemType === ItemType.WEIGHT || item.itemType === ItemType.VOLUME) {
      return featureAvailability.weightItemsEnabled && configuration.weightItemsEnabled;
    }
    if (item.itemType === ItemType.SERVICE) {
      return featureAvailability.servicesEnabled && configuration.servicesEnabled;
    }
    if (item.itemType === ItemType.RECIPE) {
      return featureAvailability.recipeItemsEnabled && configuration.recipeItemsEnabled;
    }
    return true;
  };

  const getItemCategoryName = (item) =>
    singleCategoryMode ? item.subCategoryName || item.categoryName : item.categoryName;

  const currentSessionKey = saleMode === SALE_MODES.DINE_IN && selectedTable
    ? `DINE_IN_TABLE_${selectedTable.id}`
    : "TAKEAWAY";

  const getSellableStockBaseQty = (item, batchData = null) => {
    if (item?.itemType === ItemType.SERVICE) {
      return Infinity;
    }

    if (item?.itemType === ItemType.RECIPE) {
      return Infinity;
    }

    return Number(batchData ? batchData.qty : (item?.availableBaseQty ?? 0));
  };


  useEffect(() => {
    if (!legacyCartDraftKey) return;
    try {
      localStorage.removeItem(legacyCartDraftKey);
      if (obsoleteDineInDraftKey) localStorage.removeItem(obsoleteDineInDraftKey);
    } catch {
      /* storage unavailable */
    }
  }, [legacyCartDraftKey, obsoleteDineInDraftKey]);

  useEffect(() => {
    if (!cartDraftKey) {
      lastHydratedCartDraftKeyRef.current = null;
      return;
    }
    if (lastHydratedCartDraftKeyRef.current === cartDraftKey) return;
    lastHydratedCartDraftKeyRef.current = cartDraftKey;
    hydratedCartDraftKeysRef.current.add(cartDraftKey);
    if (cartItems.length > 0) return;

    try {
      const rawDraft = localStorage.getItem(cartDraftKey);
      if (!rawDraft) return;
      const draft = JSON.parse(rawDraft);
      if (!Array.isArray(draft.cartItems) || draft.cartItems.length === 0) {
        localStorage.removeItem(cartDraftKey);
        return;
      }

      restoringCartDraftRef.current = true;
      setCartItems(draft.cartItems);
      setCustomer(draft.customer || null);
      setBillDiscount(Number(draft.billDiscount || 0));
      setOrderType(draft.orderType || ORDER_TYPES.CASH);
      setPaidAmount(Number(draft.paidAmount || 0));
      setPaymentMethod(draft.paymentMethod || "CASH");
      setBankReference(typeof draft.bankReference === "string" ? draft.bankReference : "");
      setPromotionCode(draft.promotionCode || "");
      setLoyaltyPoints(Number(draft.loyaltyPoints || 0));
      // A draft saved online must not come back as queue mode: the banner, the payment
      // methods and the checkout path all key off cartMode, and hard-defaulting it to
      // QUEUE once online carts started being drafted too meant a refresh latched the
      // till offline. Drafts from before cartMode was persisted (or written while
      // offline) fall back to what the live conditions say now.
      setCartMode(
        draft.cartMode === CART_MODES.ONLINE || draft.cartMode === CART_MODES.QUEUE
          ? draft.cartMode
          : (canUseServer && !isFreeLocalSalesPlan ? CART_MODES.ONLINE : CART_MODES.QUEUE)
      );
    } catch {
      localStorage.removeItem(cartDraftKey);
    }
  }, [cartDraftKey, cartItems.length]);

  useEffect(() => {
    if (restoringCartDraftRef.current && cartItems.length === 0) return;
    restoringCartDraftRef.current = false;
    if (!cartDraftKey || !hydratedCartDraftKeysRef.current.has(cartDraftKey)) {
      return;
    }
    if (cartItems.length === 0) {
      localStorage.removeItem(cartDraftKey);
      return;
    }

    localStorage.setItem(
      cartDraftKey,
      JSON.stringify({
        heldId: resumedHeldIdRef.current,
        cartItems,
        customer,
        billDiscount,
        orderType,
        paidAmount,
        paymentMethod,
        bankReference,
        promotionCode,
        loyaltyPoints,
        saleMode,
        // Persisted so a refresh restores the cart to the mode it was drafted in; without
        // it the restore fell back to QUEUE and an online till read as offline after a
        // refresh. Matches the other draft writers (slot switch, dine-in switch).
        cartMode: activeCartMode || cartMode || (canUseServer && !isFreeLocalSalesPlan ? CART_MODES.ONLINE : CART_MODES.QUEUE),
        savedAt: new Date().toISOString(),
      })
    );
  }, [
    activeCartMode,
    billDiscount,
    canUseServer,
    cartDraftKey,
    cartItems,
    cartMode,
    promotionCode,
    loyaltyPoints,
    customer,
    isFreeLocalSalesPlan,
    orderType,
    paidAmount,
    paymentMethod,
    bankReference,
    saleMode,
  ]);

  useEffect(() => {
    if (showPayment) {
      setPaymentError("");
    }
  }, [showPayment, paymentMethod, bankReference, customer?.id, cartItems, billDiscount, paidAmount]);

  // Warm the server-reachability probe while the cashier is still entering the
  // payment. A success is cached for 10 seconds, so by the time Confirm is
  // clicked the probe inside handlePlaceOrder answers from cache instead of
  // spending a serial /auth/me round-trip on the checkout's critical path. A
  // failure here changes nothing: the confirm-time probe still does the real
  // work, exactly as before.
  useEffect(() => {
    if (showPayment && shouldUseServerForCheckout) {
      isServerReachable();
    }
  }, [showPayment, shouldUseServerForCheckout]);

  useEffect(() => {
    if (!isFreeLocalSalesPlan) {
      setFreeLocalSalesSummary({ count: 0, total: 0 });
      return;
    }

    getFreeLocalSalesSummary()
      .then(setFreeLocalSalesSummary)
      .catch(() => setFreeLocalSalesSummary({ count: 0, total: 0 }));
  }, [isFreeLocalSalesPlan]);

  // Drives the "N waiting to sync" count on the offline banner. The same event the
  // header listens to fires on every queue write, so the count moves as sales are made.
  useEffect(() => {
    const loadQueueCount = () => {
      getOfflineQueuePressure()
        .then(setQueuePressure)
        .catch(() => setQueuePressure({ count: 0, oldestAt: null, ageHours: 0 }));
    };

    loadQueueCount();
    window.addEventListener(OFFLINE_EVENTS.OFFLINE_SALES_CHANGED, loadQueueCount);
    // The age matters as much as the count, and nothing fires an event as time passes.
    const ageTimer = window.setInterval(loadQueueCount, 300000);

    return () => {
      window.removeEventListener(OFFLINE_EVENTS.OFFLINE_SALES_CHANGED, loadQueueCount);
      window.clearInterval(ageTimer);
    };
  }, []);

  // Once a probe has failed the POS stays in queue mode, so something has to notice the
  // server coming back. Without this a five-minute ISP blip would keep the till queueing
  // for the rest of the shift.
  useEffect(() => {
    if (!serverUnreachable) return undefined;

    const recheck = async () => {
      forgetServerReachable();
      if (await isServerReachable()) {
        setServerUnreachable(false);
        toast.success("Server is back. New sales will go through normally.");
      }
    };

    const intervalId = window.setInterval(recheck, 30000);
    return () => window.clearInterval(intervalId);
  }, [serverUnreachable]);

  useEffect(() => {
    if (!canAddWarranty) {
      setWarrantyOptions([{ value: "", label: "No Warranty" }]);
      setCartItems((currentItems) => currentItems.map((item) => ({
        ...item,
        warrantyOptionValue: "",
        warrantyLabel: "",
        warrantyPeriodValue: null,
        warrantyPeriodUnit: null,
      })));
      return;
    }

    warrantyTemplatesAPI.listActive()
      .then((response) => {
        const activeTemplates = Array.isArray(response.data) ? response.data : [];
        setWarrantyOptions([
          { value: "", label: "No Warranty" },
          ...activeTemplates.map((template) => ({
            value: String(template.id),
            label: template.label,
            periodValue: template.periodValue,
            periodUnit: template.periodUnit,
          })),
        ]);
      })
      .catch((error) => {
        console.error("Failed to load warranty templates", error);
        setWarrantyOptions([{ value: "", label: "No Warranty" }]);
      });
  }, [canAddWarranty]);

  useEffect(() => {
    if (warrantyOptions.length <= 1) {
      return;
    }

    setCartItems((currentItems) =>
      currentItems.map((item) => {
        if (!item.warrantyLabel || item.warrantyOptionValue) {
          return item;
        }

        const matchingOption = warrantyOptions.find((option) =>
          option.label === item.warrantyLabel
          && option.periodValue === item.warrantyPeriodValue
          && option.periodUnit === item.warrantyPeriodUnit
        );

        return matchingOption
          ? { ...item, warrantyOptionValue: matchingOption.value }
          : item;
      })
    );
  }, [warrantyOptions]);

  useEffect(() => {
    if (!isResizingPanels) {
      return undefined;
    }

    const dragMax = maxCartPanelWidth();
    const handleMouseMove = (event) => {
      const deltaX = resizeStateRef.current.startX - event.clientX;
      const nextWidth = Math.max(CART_PANEL_MIN_WIDTH, Math.min(dragMax, resizeStateRef.current.startWidth + deltaX));
      resizeStateRef.current.nextWidth = nextWidth;
      if (resizeFrameRef.current !== null) return;
      resizeFrameRef.current = requestAnimationFrame(() => {
        resizeFrameRef.current = null;
        if (cartPanelRef.current) {
          // Write the same custom property the element is styled from, so a drag stays a
          // desktop-only measurement rather than pinning a hard width the stacked layout
          // would then inherit.
          cartPanelRef.current.style.setProperty(
            "--cart-w",
            `min(100%, ${resizeStateRef.current.nextWidth}px)`
          );
        }
      });
    };

    const handleMouseUp = () => {
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
      const settled = resizeStateRef.current.nextWidth || resizeStateRef.current.startWidth;
      setCartPanelWidth(settled);
      try {
        window.localStorage.setItem(CART_PANEL_WIDTH_KEY, String(Math.round(settled)));
      } catch {
        /* storage unavailable: the width still holds for this session */
      }
      setIsResizingPanels(false);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
    };
  }, [isResizingPanels]);

  // A width dragged on a wide monitor must not swallow the grid on a narrower one, and the
  // cap moves with the window, so re-clamp whenever the window does.
  useEffect(() => {
    const clampToViewport = () => {
      setCartPanelWidth((current) => Math.min(current, maxCartPanelWidth()));
    };
    window.addEventListener("resize", clampToViewport);
    return () => window.removeEventListener("resize", clampToViewport);
  }, []);

  const toNonNegativeNumber = (value) => {
    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return 0;
    }
    return parsed;
  };

  const roundToRupee = (value) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return 0;
    }
    return Math.max(0, Math.round(parsed + Number.EPSILON));
  };

  const updateCategoryScroll = () => {
    const container = categoryScrollRef.current;
    if (!container) {
      return;
    }

    const maxScroll = container.scrollWidth - container.clientWidth;
    setCategoryScroll({
      canLeft: container.scrollLeft > 4,
      canRight: container.scrollLeft < maxScroll - 4,
    });
  };

  const scrollCategories = (direction) => {
    const container = categoryScrollRef.current;
    if (!container) {
      return;
    }

    const firstButton = container.querySelector("button");
    const buttonWidth = firstButton ? firstButton.getBoundingClientRect().width : 96;
    const gap = window.innerWidth >= 1024 ? 8 : 6;
    const offset = (buttonWidth + gap) * 4;
    container.scrollBy({ left: direction === "left" ? -offset : offset, behavior: "smooth" });
  };

  useEffect(() => {
    updateCategoryScroll();
    window.addEventListener("resize", updateCategoryScroll);
    return () => window.removeEventListener("resize", updateCategoryScroll);
  }, [categories]);

  const calculateItemBaseTotal = (item) => {
    const qty = Number(item?.qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) return 0;

    const unitPrice = Number(item?.unitPrice || 0);
    const perSmallUnitPrice = Number(item?.perSmallUnitPrice ?? item?.perGramPrice ?? 0);

    if (item?.weightItem && (item?.qtyUnit === "G" || item?.qtyUnit === "ML")) {
      return qty * (Number.isFinite(perSmallUnitPrice) ? perSmallUnitPrice : 0);
    }

    return qty * (Number.isFinite(unitPrice) ? unitPrice : 0);
  };

  const getEffectiveDiscountType = (item) =>
    item?.effectiveDiscountType || item?.discountType || DISCOUNT_TYPES.NONE;

  const getEffectiveDiscountValue = (item) => {
    const value = item?.effectiveDiscountValue ?? item?.discountValue ?? 0;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  };

  const calculateCartItemTotal = (item) => {
    const previewLineTotal = Number(item?.effectiveLineTotal);
    if (Number.isFinite(previewLineTotal) && previewLineTotal >= 0) {
      return previewLineTotal;
    }

    let itemTotal = calculateItemBaseTotal(item);
    const discountType = getEffectiveDiscountType(item);
    const discountValue = getEffectiveDiscountValue(item);

    if (discountType === DISCOUNT_TYPES.FIXED) {
      itemTotal -= discountValue;
    } else if (discountType === DISCOUNT_TYPES.PERCENT) {
      itemTotal -= (itemTotal * discountValue) / 100;
    }

    return Math.max(0, Number.isFinite(itemTotal) ? itemTotal : 0);
  };

  const getEffectiveBillDiscount = (baseTotal) => {
    const previewDiscount = Number(billPromotionPreview?.appliedBillDiscountAmount);
    const discount = Number.isFinite(previewDiscount)
      ? previewDiscount
      : toNonNegativeNumber(billDiscount);
    return Math.max(0, Math.min(Number(baseTotal) || 0, discount));
  };

  const calculateTotal = () => {
    let total = 0;
    cartItems.forEach((item) => {
      total += calculateCartItemTotal(item);
    });

    const normalizedBillDiscount = getEffectiveBillDiscount(total);
    const afterDiscount = roundToRupee(total - normalizedBillDiscount);
    // Points only come off a sale the server prices. A sale that ends up in the offline queue
    // sends loyaltyPointsToRedeem: 0, so taking their value off here would queue a sale short
    // by the amount, with nothing spent to account for it.
    if (!canUseServer) return afterDiscount;
    return Math.max(0, roundToRupee(afterDiscount - (Number(loyaltyDiscount) || 0)));
  };

  const getCheckoutCreditAmount = (total = calculateTotal()) => {
    const normalizedTotal = roundToRupee(total || 0);
    const normalizedPaidAmount = roundToRupee(paidAmount || 0);
    if (isCreditMethod) return normalizedTotal;
    if (isCashLikeMethod) return Math.max(0, normalizedTotal - normalizedPaidAmount);
    return 0;
  };

  const getCreditLimitValidationMessage = (total = calculateTotal()) => {
    const creditAmount = getCheckoutCreditAmount(total);

    if (creditAmount <= 0) return "";

    if (isFreeLocalSalesPlan) {
      return "FREE plan supports fully paid local cash sales only";
    }

    if (!customer) {
      return "Select customer for credit sale";
    }

    if (customer.active === false) {
      return "Cannot create credit sale for inactive customer";
    }

    if (customer.creditLimit === null || customer.creditLimit === undefined || customer.creditLimit === "") {
      return "";
    }

    const limit = Number(customer.creditLimit);
    if (!Number.isFinite(limit)) {
      return "";
    }

    const currentDue = Number(customer.dueAmount || 0);
    const projectedDue = currentDue + creditAmount;

    if (projectedDue > limit) {
      const availableCredit = Math.max(0, limit - currentDue);
      return `Credit limit exceeded. Available: ${formatCurrency(availableCredit)}, credit: ${formatCurrency(creditAmount)}, limit: ${formatCurrency(limit)}`;
    }

    return "";
  };

  const getCartLineKey = (item) => `${item.itemId}-${item.batchId || "AUTO"}`;

  const getComparableQty = (item) =>
    isMeasuredItem(item)
      ? toBaseQuantity(item.qty, item.qtyUnit || item.defaultUnit, true)
      : Number(item.qty || 0);

  const getKotEligibleItems = (items) => kotEnabled ? items.filter((item) => item.isKotEnabled) : [];

  const getPendingKotItems = () => {
    const printedMap = kotPrintedQuantitiesRef.current[currentSessionKey] || {};

    return getKotEligibleItems(cartItems)
      .map((item) => {
        const lineKey = getCartLineKey(item);
        const currentQty = getComparableQty(item);
        const printedQty = Number(printedMap[lineKey] || 0);
        const deltaQty = currentQty - printedQty;

        if (deltaQty <= 0) {
          return null;
        }

        return {
          ...item,
          qty: fromBaseQuantity(deltaQty, item.qtyUnit || item.defaultUnit, item.weightItem),
        };
      })
      .filter(Boolean);
  };

  const markKotPrinted = (sessionKey) => {
    const currentPrintedMap = { ...(kotPrintedQuantitiesRef.current[sessionKey] || {}) };
    getKotEligibleItems(cartItems).forEach((item) => {
      currentPrintedMap[getCartLineKey(item)] = Math.max(
        Number(currentPrintedMap[getCartLineKey(item)] || 0),
        getComparableQty(item)
      );
    });
    kotPrintedQuantitiesRef.current[sessionKey] = currentPrintedMap;
    setKotStateVersion((value) => value + 1);
  };

  const clearCartState = ({ preserveSaleMode = true, preserveDraft = false } = {}) => {
    delete kotPrintedQuantitiesRef.current[currentSessionKey];
    try {
      if (cartDraftKey && !preserveDraft) localStorage.removeItem(cartDraftKey);
    } catch {
      /* storage unavailable */
    }
    resumedHeldIdRef.current = null;
    setCartItems([]);
    setCustomer(null);
    setCartMode(null);
    setBillDiscount(0);
      setPromotionCode("");
      setLoyaltyPoints(0);
      setLoyaltyDiscount(0);
      setLoyaltyRefreshKey((key) => key + 1);
    setOrderType(ORDER_TYPES.CASH);
    setPaidAmount(0);
    setPaymentMethod("CASH");
    setBankReference("");
    setPrintDocumentType("RECEIPT");
    setShowPayment(false);
    if (!preserveSaleMode) {
      setSaleMode(SALE_MODES.TAKEAWAY);
    }
  };
  const clearSelectedTableDraft = () => {
    clearCartState();
  };
  const clearCurrentCart = async () => {
    const savedDraft = pendingOrdersByTable[Number(selectedTableId)];
    const shouldSyncSavedDraft =
      saleMode === SALE_MODES.DINE_IN &&
      !!selectedTableId &&
      canUseServer &&
      canUseDining &&
      !!savedDraft;

    if (shouldSyncSavedDraft) {
      setSavingDraft(true);
      try {
        await pendingOrdersAPI.clearTable(selectedTableId);
        await refreshDiningState(myShift?.branchId, selectedTableId);
      } catch (error) {
        console.error(error);
        toast.error(error?.response?.data?.message || "Failed to clear table draft");
        return;
      } finally {
        setSavingDraft(false);
      }
    }

    clearCartState();
  };
  const switchQuickSaleSlot = (nextSlot) => {
    if (saleMode !== SALE_MODES.TAKEAWAY || nextSlot === quickSaleSlot || nextSlot < 1 || nextSlot > quickSaleSlotCount) return;
    if (cartDraftKey && cartItems.length > 0) {
      localStorage.setItem(cartDraftKey, JSON.stringify({ cartItems, customer, billDiscount, orderType, paidAmount, paymentMethod, bankReference, promotionCode, loyaltyPoints, saleMode: SALE_MODES.TAKEAWAY, cartMode: activeCartMode || cartMode, savedAt: new Date().toISOString() }));
    }
    setQuickSaleSlot(nextSlot);
    setCartItems([]); setCustomer(null); setBillDiscount(0); setPromotionCode(""); setLoyaltyPoints(0);
    setOrderType(ORDER_TYPES.CASH); setPaidAmount(0); setPaymentMethod("CASH"); setBankReference(""); setCartMode(null); setShowPayment(false);
  };

  const mapPendingItemToCartItem = (pendingItem) => {
    const sourceItem = allItems.find((item) => Number(item.id) === Number(pendingItem.itemId));
    const weightItem = isMeasuredItem(sourceItem || pendingItem);
    const qtyUnit = pendingItem.qtyUnit || sourceItem?.defaultUnit || "PCS";
    const unitPrice = Number(pendingItem.unitPrice || 0);

    return {
      itemId: pendingItem.itemId,
      batchId: pendingItem.batchId,
      name: pendingItem.itemName,
      barcode: pendingItem.barcode || sourceItem?.barcode,
      unitPrice,
      perSmallUnitPrice: getPerSmallUnitPrice(unitPrice, weightItem),
      perGramPrice: getPerSmallUnitPrice(unitPrice, weightItem),
      qty: Number(pendingItem.qty || 0),
      qtyUnit,
      weightItem,
      itemType: sourceItem?.itemType || ItemType.NORMAL,
      defaultUnit: sourceItem?.defaultUnit || qtyUnit,
      discountType: pendingItem.discountType || DISCOUNT_TYPES.NONE,
      discountValue: Number(pendingItem.discountValue || 0),
      promotionExcluded: !!pendingItem.excludePromotions,
      warrantyOptionValue: "",
      warrantyLabel: pendingItem.warrantyLabel || "",
      warrantyPeriodValue: pendingItem.warrantyPeriodValue || null,
      warrantyPeriodUnit: pendingItem.warrantyPeriodUnit || null,
      stockBaseQty: getSellableStockBaseQty(sourceItem || pendingItem),
      image: sourceItem?.imageUrl,
      isKotEnabled: !!sourceItem?.isKotEnabled,
    };
  };

  const applyPendingOrderToCart = (pendingOrder) => {
    setCartItems(Array.isArray(pendingOrder?.items) ? pendingOrder.items.map(mapPendingItemToCartItem) : []);
    setCartMode(CART_MODES.ONLINE);
    setBillDiscount(Number(pendingOrder?.billDiscount || 0));
    setCustomer(
      pendingOrder?.customerId
        ? {
          id: pendingOrder.customerId,
          name: pendingOrder.customerName,
          phone: "",
        }
        : null
    );
  };

  const refreshDiningState = async (branchId, preserveSelectedId = selectedTableId) => {
    if (!canUseServer) {
      setDiningTables([]);
      setPendingOrders([]);
      return;
    }

    if (!branchId) {
      setDiningTables([]);
      setPendingOrders([]);
      return;
    }

    try {
      setLoadingDiningState(true);
      const [tablesResponse, pendingResponse] = await Promise.all([
        diningTablesAPI.listByBranch(branchId),
        pendingOrdersAPI.listByBranch(branchId),
      ]);
      const nextTables = Array.isArray(tablesResponse.data) ? tablesResponse.data : [];
      const nextPending = Array.isArray(pendingResponse.data) ? pendingResponse.data : [];
      setDiningTables(nextTables);
      setPendingOrders(nextPending);

      if (preserveSelectedId) {
        const matched = nextTables.find((table) => Number(table.id) === Number(preserveSelectedId));
        setSelectedTableId(matched ? matched.id : null);
      }
    } catch (error) {
      console.error(error);
      toast.error("Failed to load dining tables");
    } finally {
      setLoadingDiningState(false);
    }
  };

  useEffect(() => {
    const loadMyShift = async () => {
      try {
        setLoadingShift(true);
        if (!canUseServer) {
          setMyShift(null);
          if (fallbackBranchId) {
            await fetchProducts(fallbackBranchId);
          } else {
            setAllItems([]);
            setCategories(["All"]);
          }
          return;
        }

        let res;

        if (isAdminUser) {
          if (!selectedBranchId || selectedBranchId === 0) {
            setMyShift(null);
            setLoadingShift(false);
            return;
          }
          res = await shiftsAPI.getAdminCurrent(selectedBranchId);
        } else {
          res = await shiftsAPI.getMine();
        }

        if (res.data && res.data.status === "OPEN") {
          setMyShift(res.data);
          fetchProducts(res.data.branchId);
        } else {
          setMyShift(null);
        }
      } catch (error) {
        setMyShift(null);
      } finally {
        setLoadingShift(false);
      }
    };

    loadMyShift();
  }, [canUseServer, fallbackBranchId, isAdminUser, selectedBranchId]);

  useEffect(() => {
    const receiptBranchId = myShift?.branchId || effectiveBranchId;

    if (!receiptBranchId) {
      setReceiptSettings(null);
      setKotReceiptSettings(null);
      return;
    }

    const loadReceiptSettings = async () => {
      try {
        if (canUseServer) {
          const [thermalResponse, kotResponse] = await Promise.all([
            receiptSettingsAPI.getByBranch(receiptBranchId, PRINT_TEMPLATE_TYPES.THERMAL),
            receiptSettingsAPI.getByBranch(receiptBranchId, PRINT_TEMPLATE_TYPES.KOT),
          ]);

          setReceiptSettings(thermalResponse.data);
          setKotReceiptSettings(kotResponse.data);

          await Promise.all([
            cacheReceiptSettings(receiptBranchId, PRINT_TEMPLATE_TYPES.THERMAL, thermalResponse.data),
            cacheReceiptSettings(receiptBranchId, PRINT_TEMPLATE_TYPES.KOT, kotResponse.data),
          ]);
          return;
        }

        const [cachedThermalSettings, cachedKotSettings] = await Promise.all([
          getCachedReceiptSettings(receiptBranchId, PRINT_TEMPLATE_TYPES.THERMAL),
          getCachedReceiptSettings(receiptBranchId, PRINT_TEMPLATE_TYPES.KOT),
        ]);

        setReceiptSettings(cachedThermalSettings);
        setKotReceiptSettings(cachedKotSettings);
      } catch (error) {
        console.error("Failed to load receipt settings", error);
        const [cachedThermalSettings, cachedKotSettings] = await Promise.all([
          getCachedReceiptSettings(receiptBranchId, PRINT_TEMPLATE_TYPES.THERMAL),
          getCachedReceiptSettings(receiptBranchId, PRINT_TEMPLATE_TYPES.KOT),
        ]);
        setReceiptSettings(cachedThermalSettings);
        setKotReceiptSettings(cachedKotSettings);
      }
    };

    loadReceiptSettings();
  }, [canUseServer, effectiveBranchId, myShift?.branchId]);

  useEffect(() => {
    if (saleMode === SALE_MODES.DINE_IN && canUseServer && canUseDining && myShift?.branchId) {
      refreshDiningState(myShift.branchId);
    }
  }, [canUseDining, canUseServer, saleMode, myShift?.branchId]);

  useEffect(() => {
    if ((!canUseServer || !canUseDining) && saleMode === SALE_MODES.DINE_IN) {
      setSaleMode(SALE_MODES.TAKEAWAY);
      setSelectedTableId(null);
      setDiningTables([]);
      setPendingOrders([]);
      toast.error(canUseDining ? "POS switched to takeaway-only queue mode." : diningUnavailableMessage);
    }
  }, [canUseDining, canUseServer, diningUnavailableMessage, saleMode]);

  const fetchProducts = async (branchId) => {
    if (!branchId) {
      setAllItems([]);
      setCategories(["All"]);
      return;
    }

    try {
      let items = [];

      if (canUseServer) {
        const response = await itemsAPI.getPosCatalogue(branchId);
        items = Array.isArray(response.data) ? response.data : [];
        // Not awaited. This is the offline copy, not the screen: writing 8,000 rows to
        // IndexedDB takes seconds, and awaiting it left the grid empty for all of them -
        // on every branch change and after every sale, since this runs again each time.
        // The copy lands moments later, long before a till could go offline and need it.
        cacheItemsForBranch(branchId, items).catch((error) =>
          console.error("Failed to cache items for offline use", error));
      } else {
        items = await getCachedItemsForBranch(branchId);
      }

      items = items.filter((item) => {
        if (!isConfiguredItemTypeVisible(item)) return false;
        if (item.itemType === ItemType.SERVICE || item.itemType === ItemType.RECIPE) return true;
        if (item.batches && item.batches.length > 0) return true;
        if (item.availableQty !== undefined && item.availableQty !== null) return true;
        return false;
      }).map((item) => ({
        ...item,
        stockUnmanaged: isFreeStockUnmanagedPlan && item.itemType !== ItemType.SERVICE && item.itemType !== ItemType.RECIPE,
        searchBlob: buildSearchBlob(item),
      }));

      setAllItems(items);

      const uniqueCats = ["All", ...new Set(items.map((item) => getItemCategoryName(item)).filter(Boolean))];
      setCategories(uniqueCats);
    } catch (error) {
      console.error(error);
      const cachedItems = await getCachedItemsForBranch(branchId);
      if (cachedItems.length > 0) {
        const localItems = cachedItems
          .filter(isConfiguredItemTypeVisible)
          .map((item) => ({
            ...item,
            stockUnmanaged: isFreeStockUnmanagedPlan && item.itemType !== ItemType.SERVICE && item.itemType !== ItemType.RECIPE,
            searchBlob: buildSearchBlob(item),
          }));
        setAllItems(localItems);
        setCategories(["All", ...new Set(localItems.map((item) => getItemCategoryName(item)).filter(Boolean))]);
        toast.error("Live refresh failed. Using cached items.");
      } else {
        setAllItems([]);
        setCategories(["All"]);
        toast.error(canUseServer ? "Failed to load products" : "No offline item cache for this branch");
      }
    }
  };

  // Category and text filter in one place, so the grid and the Enter handler can never
  // disagree about what a query matches. The grid passes the deferred query, the Enter
  // handler passes the live one.
  const selectItems = useCallback((query) => {
    let result = allItems;
    if (activeCategory !== "All") {
      result = result.filter((item) =>
        (singleCategoryMode ? item.subCategoryName || item.categoryName : item.categoryName) === activeCategory);
    }
    const needle = String(query ?? "").trim().toLowerCase();
    if (needle) {
      result = result.filter((item) => (item.searchBlob ?? buildSearchBlob(item)).includes(needle));
    }
    return result;
  }, [allItems, activeCategory, singleCategoryMode]);

  // The list the grid draws from. Derived rather than stored: as state it cost a second
  // render of this whole page on every keystroke, and could disagree with allItems for a
  // frame. Deferred so the letters a cashier types appear immediately and the grid catches
  // up a beat later, instead of the input waiting for eight thousand items to be sifted.
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredItems = useMemo(
    () => selectItems(deferredSearchQuery),
    [selectItems, deferredSearchQuery]
  );

  // A new search or category is a new list: start from the top of it, and put the grid back
  // to the top too, or the cashier lands mid-way down results they have not seen.
  useEffect(() => {
    setVisibleCount(ITEM_PAGE_SIZE);
    if (gridScrollRef.current) gridScrollRef.current.scrollTop = 0;
  }, [activeCategory, deferredSearchQuery, allItems]);

  // What is on screen. Everything else in this page - the barcode match, the Enter-to-add
  // shortcut, the counts - keeps reading filteredItems, so the window is a drawing detail
  // and never changes what a search finds.
  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );

  // Draw the next batch when the foot of the grid comes into view. rootMargin starts it a
  // screen early, so the tiles are already there by the time the cashier reaches them.
  useEffect(() => {
    const sentinel = gridSentinelRef.current;
    const root = gridScrollRef.current;
    if (!sentinel || !root || visibleCount >= filteredItems.length) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((count) => Math.min(count + ITEM_PAGE_SIZE, filteredItems.length));
        }
      },
      { root, rootMargin: "600px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filteredItems.length, visibleCount]);

  const addToCart = (item) => {
    if (!canSell) {
      toast.error(canUseServer ? "Please open a shift first!" : "POS queue mode is not ready for this branch");
      return;
    }

    const itemBatches = Array.isArray(item?.batches) ? item.batches.filter((batch) => Number(batch?.qty || 0) > 0) : [];
    if (!isBatchlessItem(item) && itemBatches.length > 1) {
      setSelectedBatchItem(item);
      setShowBatchModal(true);
      return;
    }

    if (!isBatchlessItem(item) && itemBatches.length === 1) {
      const batch = itemBatches[0];
      processAddToCart(item, batch.price ?? item.sellingPrice ?? 0, 1, batch);
      return;
    }

    processAddToCart(item, item.sellingPrice || 0, 1, null);
  };

  const processAddToCart = (item, price, qty, batchData = null) => {
    if (cartItems.length === 0 && !cartMode) {
      setCartMode(canUseServer && !isFreeLocalSalesPlan ? CART_MODES.ONLINE : CART_MODES.QUEUE);
    }

    const unlimitedStockItem = isUnlimitedStockItem(item);
    const isWeight = isMeasuredItem(item);
    const baseScaledStockItem = isBaseScaledStockItem(item);
    const batchId = isBatchlessItem(item) ? null : (batchData ? batchData.batchId : null);

    const defaultUnit = item.defaultUnit || "PCS";
    const qtyToAdd = isWeight ? getInitialMeasuredQuantity(defaultUnit) : qty;
    const stockBaseQty = getSellableStockBaseQty(item, batchData);
    const requestedBaseQty = baseScaledStockItem ? toBaseQuantity(qtyToAdd, defaultUnit, true) : qtyToAdd;

    if (!unlimitedStockItem && stockBaseQty < requestedBaseQty && !stockOverrideCanProceed) {
      toast.error(item.itemType === ItemType.RECIPE ? "Item is Out of Stock!" : `Insufficient stock! Available: ${formatStockDisplay(item, batchData)}`);
      return;
    } else if (!unlimitedStockItem && stockBaseQty < requestedBaseQty) {
      toast.error(item.itemType === ItemType.RECIPE ? "Recipe ingredient stock is low. Override will be required at checkout." : `Low stock. Override will be required at checkout. Available: ${formatStockDisplay(item, batchData)}`);
    }

    const existingIndex = cartItems.findIndex(
      (cartItem) => String(cartItem.itemId) === String(item.id) && String(cartItem.batchId || "AUTO") === String(batchId || "AUTO")
    );

    if (existingIndex !== -1) {
      const newItems = [...cartItems];
      const currentItem = newItems[existingIndex];
      const incrementQty = isWeight
        ? getMeasuredStep(currentItem.qtyUnit || currentItem.defaultUnit)
        : qty;
      const nextQty = currentItem.qty + incrementQty;
      const nextBaseQty = isBaseScaledStockItem(currentItem)
        ? toBaseQuantity(nextQty, currentItem.qtyUnit || currentItem.defaultUnit, true)
        : nextQty;

      if (!unlimitedStockItem && nextBaseQty > currentItem.stockBaseQty && !stockOverrideCanProceed) {
        toast.error(item.itemType === ItemType.RECIPE ? "Low stock." : `Low stock. Available: ${formatStockDisplay(item, batchData)}`);
        return;
      } else if (!unlimitedStockItem && nextBaseQty > currentItem.stockBaseQty) {
        toast.error(item.itemType === ItemType.RECIPE ? "Recipe ingredient stock is low. Override will be required at checkout." : `Low stock. Override will be required at checkout. Available: ${formatStockDisplay(item, batchData)}`);
      }

      newItems[existingIndex] = { ...newItems[existingIndex], qty: nextQty };
      setCartItems(newItems);
    } else {
      const unitPrice = Number(price);
      const smallUnitPrice = getPerSmallUnitPrice(unitPrice, isWeight);

      setCartItems((prev) => [
        ...prev,
        {
          itemId: item.id,
          batchId,
          name: item.name,
          altName: item.altName || null,
          barcode: item.barcode,
          unitPrice,
          perSmallUnitPrice: smallUnitPrice,
          perGramPrice: smallUnitPrice,
          qty: qtyToAdd,
          qtyUnit: defaultUnit,
          weightItem: isWeight,
          itemType: item.itemType,
          defaultUnit,
          discountType: DISCOUNT_TYPES.NONE,
          discountValue: 0,
          promotionExcluded: false,
          warrantyOptionValue: "",
          warrantyLabel: "",
          warrantyPeriodValue: null,
          warrantyPeriodUnit: null,
          stockBaseQty,
          stockUnmanaged: !!item.stockUnmanaged,
          image: item.imageUrl,
          isKotEnabled: !!item.isKotEnabled,
        },
      ]);
    }

    setSearchQuery("");
  };

  // Adds an item to the cart with an exact quantity/amount already resolved
  // server-side (from a decoded scale barcode), instead of the usual
  // qty=1-then-adjust flow. Mirrors processAddToCart's weight-item cart line
  // shape so downstream cart total / order-submit code needs no changes,
  // only the price-per-unit is derived from the server's resolvedAmount
  // (rather than item.sellingPrice) so the cart total matches exactly what
  // the scale label encoded even if sellingPrice has moved since printing.
  const addScaleResolvedToCart = (item, resolvedQuantity, resolvedUnit, resolvedAmount) => {
    if (!canSell) {
      toast.error(canUseServer ? "Please open a shift first!" : "POS queue mode is not ready for this branch");
      return;
    }

    const qty = Number(resolvedQuantity);
    const amount = Number(resolvedAmount);
    const unit = String(resolvedUnit || item.defaultUnit || "PCS").toUpperCase();

    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(amount) || amount < 0) {
      // Malformed resolution, fall back to the normal add-to-cart flow.
      addToCart(item);
      return;
    }

    const unlimitedStockItem = isUnlimitedStockItem(item);
    const baseScaledStockItem = isBaseScaledStockItem(item);
    const stockBaseQty = getSellableStockBaseQty(item, null);
    const requestedBaseQty = baseScaledStockItem ? toBaseQuantity(qty, unit, true) : qty;

    if (!unlimitedStockItem && stockBaseQty < requestedBaseQty && !stockOverrideCanProceed) {
      toast.error(`Insufficient stock! Available: ${formatStockDisplay(item)}`);
      return;
    } else if (!unlimitedStockItem && stockBaseQty < requestedBaseQty) {
      toast.error(`Low stock. Override will be required at checkout. Available: ${formatStockDisplay(item)}`);
    }

    if (cartItems.length === 0 && !cartMode) {
      setCartMode(canUseServer && !isFreeLocalSalesPlan ? CART_MODES.ONLINE : CART_MODES.QUEUE);
    }

    const isSmallUnit = unit === "G" || unit === "ML";
    const perSmallUnitPrice = isSmallUnit ? amount / qty : amount / qty / STOCK_BASE_UNITS_PER_UNIT;
    const unitPrice = isSmallUnit ? perSmallUnitPrice * STOCK_BASE_UNITS_PER_UNIT : amount / qty;

    setCartItems((prev) => [
      ...prev,
      {
        itemId: item.id,
        batchId: null,
        name: item.name,
        altName: item.altName || null,
        barcode: item.barcode,
        unitPrice,
        perSmallUnitPrice,
        perGramPrice: perSmallUnitPrice,
        qty,
        qtyUnit: unit,
        weightItem: true,
        itemType: item.itemType,
        defaultUnit: item.defaultUnit || unit,
        discountType: DISCOUNT_TYPES.NONE,
        discountValue: 0,
        promotionExcluded: false,
        warrantyOptionValue: "",
        warrantyLabel: "",
        warrantyPeriodValue: null,
        warrantyPeriodUnit: null,
        stockBaseQty,
        stockUnmanaged: !!item.stockUnmanaged,
        image: item.imageUrl,
        isKotEnabled: !!item.isKotEnabled,
        // UI-only cue (never sent to the backend, createOrderItemPayload
        // whitelists fields) so the cart can show why a decimal weight/price
        // appeared without the cashier typing it.
        scaleResolved: true,
      },
    ]);

    setSearchQuery("");
    toast.success(`Scale label scanned: ${formatStockQuantity(qty)} ${unit}, ${formatCurrency(amount)} added`);
  };

  // A barcode fetched via the server ID lookup (fallback path below), either
  // a plain exact match or one decoded from a scale barcode for this branch.
  const addResolvedBarcodeItemToCart = (resolvedItem) => {
    const annotatedItem = {
      ...resolvedItem,
      stockUnmanaged: isFreeStockUnmanagedPlan && resolvedItem.itemType !== ItemType.SERVICE && resolvedItem.itemType !== ItemType.RECIPE,
    };

    const hasScaleResolution =
      annotatedItem.scaleResolvedQuantity !== null && annotatedItem.scaleResolvedQuantity !== undefined &&
      annotatedItem.scaleResolvedAmount !== null && annotatedItem.scaleResolvedAmount !== undefined;

    if (!hasScaleResolution) {
      addToCart(annotatedItem);
      return;
    }

    addScaleResolvedToCart(
      annotatedItem,
      annotatedItem.scaleResolvedQuantity,
      annotatedItem.scaleResolvedUnit,
      annotatedItem.scaleResolvedAmount
    );
  };

  const handleSearchKeyDown = async (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();

    // Read the text off the input, not off searchQuery. The input is controlled, and a
    // scanner delivers a whole label and its Enter faster than React commits: the handler
    // bound to the node is then a closure from an earlier render still holding a couple of
    // characters, and a one-letter query matched half the catalogue and sold its first row.
    // The DOM node's value is the text that is actually there at the moment of the keydown.
    const query = String(e.target.value ?? searchQuery).trim();

    // Enter consumes the query, so empty the box now rather than leaving it to whichever
    // branch below happens to return. The node is cleared alongside the state for the same
    // reason the value was read off it: two labels scanned back to back would otherwise
    // have the second one's characters land on top of the first one's uncommitted text.
    e.target.value = "";
    await submitSearchQuery(query);
  };

  /**
   * Resolve one query the same way Enter in the search box does.
   *
   * <p>Split out of the keydown handler so a label caught coming out of the quantity box
   * takes the identical path: exact barcode, then scale decode, then server lookup. Keeping
   * one entry point means a redirected scan cannot drift from a normally scanned one.
   */
  const submitSearchQuery = async (query) => {
    setSearchQuery("");

    if (!query) {
      logScanDebug("E0", { reason: "empty-query" });
      toast.error("Nothing was read. Scan again. (E0)");
      return;
    }

    // Everything below decides from the live query, never from filteredItems.
    // filteredItems is built from the deferred query, which lags a scanner by
    // design: a scanner delivers a whole label and its Enter inside a couple of
    // frames, so on Enter the deferred list is usually still the unfiltered
    // catalogue. Reading it here meant the "nothing matched" branch was
    // unreachable for a scanner, so a scale label never reached the server
    // decode below, and the fuzzy fallback quietly sold catalogue item number
    // one instead.
    const lowered = query.toLowerCase();

    // A scanned barcode names exactly one item, so it wins whichever category
    // tab happens to be open.
    let itemToAdd = allItems.find((item) => item.barcode?.toLowerCase() === lowered);

    if (!itemToAdd) {
      // A label this branch's scale could have printed is never a text search,
      // whatever it happens to look like.
      const decoded = describeScaleBarcode(query, configuration);

      if (decoded.ok) {
        // Resolved here rather than over the network. The catalogue is already in memory
        // with every barcode in it, and the till has to be able to finish this sale with
        // the server down: a shop that scans scale labels is scanning them all day, and
        // normal barcodes already work offline. The server is still asked below, but only
        // for the one case the snapshot genuinely cannot answer.
        const scaleItem = allItems.find((item) => item.barcode?.toLowerCase() === decoded.itemCode.toLowerCase());

        if (scaleItem) {
          const sale = resolveScaleSale(scaleItem, decoded);
          if (!sale.ok) {
            logScanDebug(sale.code || "E9", { query, itemCode: decoded.itemCode, reason: sale.reason });
            toast.error(sale.code ? `${sale.reason} (${sale.code})` : sale.reason);
            return;
          }
          addScaleResolvedToCart(scaleItem, sale.quantity, sale.unit, sale.amount);
          return;
        }
        // The label read fine but this till has never seen that item code. That is the one
        // thing the snapshot can be wrong about, since it is only as new as the last sale,
        // so fall through to the server and let it look at the real catalogue.
      }

      const matches = decoded.ok ? [] : selectItems(query);

      // A partial text match is not an exact barcode match. When online, ask the
      // server for the exact barcode before asking the cashier to choose from the
      // fuzzy search results; the POS catalogue may still be loading or stale.
      if (matches.length === 0 || (canUseServer && effectiveBranchId)) {
        // A label that looks like this branch's scale layout but failed to split is
        // never a text search: showing the split failure (E1/E2/E4, E3 when a check
        // digit is configured) with the scanned text tells a truncated scan apart
        // from a wrong scale layout. E5 (decoding OFF / bad config) still falls
        // through to the server so a normal barcode is never blocked by scale code.
        const prefixLength = Number(configuration?.scaleBarcodePrefixLength) || 0;
        const configuredPrefixes = parseScalePrefixes(configuration?.scaleBarcodePrefix);
        const scanPrefix = query.slice(0, prefixLength).toUpperCase();
        const expectedScaleLength = prefixLength
          + (Number(configuration?.scaleBarcodeItemCodeLength) || 0)
          + (Number(configuration?.scaleBarcodeValueLength) || 0)
          + (configuration?.scaleBarcodeHasCheckDigit ? 1 : 0);
        const hasScalePrefix = prefixLength > 0 && configuredPrefixes.length > 0
          ? configuredPrefixes.some((prefix) => prefix.slice(0, prefixLength).startsWith(scanPrefix))
          : query.length === expectedScaleLength;
        const isScaleDecodeFailure = !decoded.ok
          && ["E1", "E2", "E3", "E4"].includes(decoded?.code)
          && hasScalePrefix;
        if (isScaleDecodeFailure) {
          logScanDebug(decoded.code, { query, reason: decoded.reason });
          toast.error(scaleDecodeErrorMessage(decoded, query));
          return;
        }
        // No client-side match, fall back to the server barcode lookup, which
        // also decodes scale barcodes (weight/price embedded in the digits)
        // per this branch's settings.
        //
        // Deliberately no timeout of its own. Some of these shops run on weak mobile
        // signal, and a lookup that gives up early is not a slow answer, it is a wrong
        // one: the cashier is told the item does not exist when it does, and goes
        // looking for a data problem that is not there. Waiting is the cheaper mistake.
        if (canUseServer && effectiveBranchId) {
          try {
            const response = await itemsAPI.getByBarcode(query, effectiveBranchId);
            if (response.data) {
              addResolvedBarcodeItemToCart(response.data);
              return;
            }
          } catch (error) {
            const status = error?.response?.status;
            if (status !== 404) {
              console.error(error);
            }
            const serverMessage = getApiErrorMessage(error, scaleNotFoundMessage(decoded));
            if (status === 404 && matches.length > 0) {
              toast.error("Select the item from the search results.");
              return;
            }
            // The server distinguishes "nothing matched this at all" from "the scale
            // label read fine, the catalogue is what is wrong", and which of the two it
            // is decides whether the shop looks at the item or at the scale settings.
            if (status !== 404 && !/\(E1[0-4]\)/.test(serverMessage)) {
              logScanDebug("E13", { query, serverMessage });
              toast.error(`${serverMessage} Server error, not a missing item. Retry. (E13)`);
              return;
            }
            const tagged = /\(E1[0-4]\)/.test(serverMessage)
              ? serverMessage
              : `${serverMessage} (E10)`;
            // Decoded locally but unknown here and unknown on the server too: keep the
            // decoded weight/item-code in the message (E6), not a flat "not found".
            const fallback = decoded.ok
              ? `Scale read OK (code ${decoded.itemCode}) but no item matched "${truncateScanned(query)}" (E6)`
              : scaleDecodeErrorMessage(decoded, query);
            logScanDebug(decoded.ok ? "E6" : "E10", { query, serverMessage, itemCode: decoded?.itemCode });
            toast.error(status === 404 && !error?.response?.data?.message ? fallback : tagged);
            return;
          }
        }

        // Offline, or no branch to ask about. A decoded label still knows more than
        // "Item not found" does, and that is the whole message a shop gets to act on.
        if (decoded.ok) {
          logScanDebug("E14", { query, itemCode: decoded.itemCode });
          toast.error(`Offline: code ${decoded.itemCode} unknown on this till. Sync & retry. (E14)`);
          return;
        }
        logScanDebug(decoded?.code || "E10", { query, reason: decoded?.reason });
        toast.error(scaleDecodeErrorMessage(decoded, query));
        return;
      }

      // Enter is deliberately not a "choose the first search result" shortcut.
      // A barcode scanner can send a malformed/partial label that happens to match
      // several item names or barcodes; adding matches[0] would silently sell the
      // wrong item. Search results remain clickable, while Enter only adds an exact
      // barcode or a successfully decoded scale barcode.
      toast.error(matches.length > 0 ? "Select the item from the search results." : "Item not found.");
      return;
    }

    const stockQty = getSellableStockBaseQty(itemToAdd);

    if (!isUnlimitedStockItem(itemToAdd) && stockQty <= 0 && !stockOverrideCanProceed) {
      toast.error("Item is Out of Stock!");
      return;
    }
    addToCart(itemToAdd);
  };

  /**
   * Add a label that was typed into a cart quantity box by mistake.
   *
   * <p>Quantity boxes now take focus automatically, so a scan made without pressing Enter
   * first lands there. Cart rolls the field back and hands the characters here; from this
   * point it is an ordinary scan, so it goes through the same resolution and the search box
   * ends up with focus for the next one.
   */
  const addScannedCode = (code) => {
    const query = String(code ?? "").trim();
    focusSearch();
    if (!query) return;
    submitSearchQuery(query);
  };

  const updateQuantity = (index, newQty) => {
    const item = cartItems[index];
    const unlimitedStockItem = isUnlimitedStockItem(item);

    const finalQty = isMeasuredStockItem(item) && (item.qtyUnit === "KG" || item.qtyUnit === "L")
      ? Math.round(newQty * 1000) / 1000
      : Math.round(newQty);

    if (finalQty < 0) return;

    if (!unlimitedStockItem) {
      const compareQty = isBaseScaledStockItem(item)
        ? toBaseQuantity(finalQty, item.qtyUnit || item.defaultUnit, true)
        : finalQty;
      if (compareQty > item.stockBaseQty && !stockOverrideCanProceed) {
        toast.error(item.stockBaseQty > 0 ? "Low stock." : "Item is Out of Stock!");
        return;
      } else if (compareQty > item.stockBaseQty) {
        toast.error("Low stock. Override will be required at checkout.");
      }
    }

    const newItems = [...cartItems];
    newItems[index].qty = finalQty;
    setCartItems(newItems);

  };

  const updateUnitPrice = (index, newPrice) => {
    const newItems = [...cartItems];
    const nextUnitPrice = toNonNegativeNumber(newPrice);
    newItems[index].unitPrice = nextUnitPrice;
    if (newItems[index].weightItem) {
      newItems[index].perSmallUnitPrice = getPerSmallUnitPrice(nextUnitPrice, true);
      newItems[index].perGramPrice = getPerSmallUnitPrice(nextUnitPrice, true);
    }
    setCartItems(newItems);
  };

  const focusSearch = () => {
    searchInputRef.current?.focus({ preventScroll: true });
  };

  const handleResizeStart = (event) => {
    resizeStateRef.current = {
      startX: event.clientX,
      startWidth: cartPanelWidth,
      nextWidth: cartPanelWidth,
    };
    setIsResizingPanels(true);
  };

  const updateQtyUnit = (index, unit) => {
    const newItems = [...cartItems];
    const item = newItems[index];

    item.qtyUnit = unit;
    item.qty = getInitialMeasuredQuantity(unit);
    setCartItems(newItems);
  };

  const removeItem = async (index) => {
    const nextItems = cartItems.filter((_, itemIndex) => itemIndex !== index);
    const savedDraft = pendingOrdersByTable[Number(selectedTableId)];
    const shouldSyncSavedDraft =
      saleMode === SALE_MODES.DINE_IN &&
      !!selectedTableId &&
      canUseServer &&
      canUseDining &&
      !!savedDraft;

    if (shouldSyncSavedDraft) {
      setSavingDraft(true);
      try {
        if (nextItems.length === 0) {
          await pendingOrdersAPI.clearTable(selectedTableId);
        } else {
          await pendingOrdersAPI.saveForTable(selectedTableId, createPendingOrderPayload(nextItems));
        }
        await refreshDiningState(myShift?.branchId, selectedTableId);
      } catch (error) {
        console.error(error);
        toast.error(error?.response?.data?.message || "Failed to update table draft");
        return;
      } finally {
        setSavingDraft(false);
      }
    }

    setCartItems(nextItems);
  };

  const handleInlineDiscount = (index, type, value) => {
    const newItems = [...cartItems];
    newItems[index].discountType = type;
    newItems[index].discountValue = toNonNegativeNumber(value);
    newItems[index].effectiveDiscountType = undefined;
    newItems[index].effectiveDiscountValue = undefined;
    newItems[index].appliedDiscountAmount = undefined;
    newItems[index].promotionId = null;
    newItems[index].promotionName = "";
    newItems[index].promotionDiscountAmount = 0;
    newItems[index].promotionApplied = false;
    newItems[index].promotionDecisions = undefined;
    newItems[index].effectiveLineTotal = undefined;
    setCartItems(newItems);
  };

  /**
   * Take every line-level offer off one line, or put it back.
   *
   * The engine's stamped fields are cleared locally so the row reads list price the instant the
   * cashier clicks; the preview that follows re-prices the whole cart and fills them in again,
   * and an excluded line comes back with `promotionApplied: false`, so what the row shows and
   * what the server priced are the same thing. The cashier's own discount is untouched either
   * way: excluding stands the offers down, it does not clear what they typed.
   */
  const setPromotionExcluded = (index, excluded) => {
    setCartItems((currentItems) => currentItems.map((item, i) => (
      i === index
        ? {
          ...item,
          promotionExcluded: excluded,
          promotionId: null,
          promotionName: "",
          promotionDiscountAmount: 0,
          promotionApplied: false,
          promotionDecisions: undefined,
          effectiveDiscountType: undefined,
          effectiveDiscountValue: undefined,
          appliedDiscountAmount: undefined,
          effectiveLineTotal: undefined,
        }
        : item
    )));
    focusSearch();
  };

  const removePromotion = (index) => setPromotionExcluded(index, true);
  const restorePromotion = (index) => setPromotionExcluded(index, false);

  const updateWarranty = (index, optionValue) => {
    if (!canAddWarranty) {
      return;
    }
    const selectedOption = warrantyOptions.find((option) => option.value === optionValue) || warrantyOptions[0];
    const newItems = [...cartItems];
    newItems[index].warrantyOptionValue = selectedOption.value;
    newItems[index].warrantyLabel = selectedOption.label === "No Warranty" ? "" : selectedOption.label;
    newItems[index].warrantyPeriodValue = selectedOption.periodValue || null;
    newItems[index].warrantyPeriodUnit = selectedOption.periodUnit || null;
    setCartItems(newItems);
  };

  const createOrderItemPayload = (item, useEffectiveDiscount = true) => {
    const excluded = !!item.promotionExcluded;
    const payload = {
      itemId: item.itemId,
      batchId: item.batchId,
      qty: item.qty,
      qtyUnit: item.weightItem ? (item.qtyUnit || item.defaultUnit) : undefined,
      unitPrice: item.unitPrice,
      discountType: useEffectiveDiscount ? getEffectiveDiscountType(item) : (item.discountType || DISCOUNT_TYPES.NONE),
      discountValue: useEffectiveDiscount ? getEffectiveDiscountValue(item) : toNonNegativeNumber(item.discountValue),
      excludePromotions: excluded,
    };

    // Offline, the till is the only thing that knows which promotion priced this line; the
    // server records it rather than working it out again. A line whose offers the cashier took
    // off has none to attribute, whatever it was priced at a moment ago.
    if (!excluded && item.promotionApplied && item.promotionId) {
      payload.promotionId = item.promotionId;
      payload.promotionName = item.promotionName || undefined;
      payload.promotionDiscountAmount = Number(item.promotionDiscountAmount || 0);
    }

    if (canAddWarranty) {
      payload.warrantyLabel = item.warrantyLabel || undefined;
      payload.warrantyPeriodValue = item.warrantyPeriodValue || undefined;
      payload.warrantyPeriodUnit = item.warrantyPeriodUnit || undefined;
    }

    return payload;
  };

  // Keep the bundle fresh while there is a connection, and load whatever was last stored when
  // there is not. Fetched per branch, because a promotion can be pinned to one.
  useEffect(() => {
    if (!effectiveBranchId) {
      setPromotionBundle(null);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      if (canUseServer) {
        try {
          const response = await promotionsAPI.bundle(effectiveBranchId);
          if (cancelled) return;
          setPromotionBundle(response.data);
          await cachePromotionBundle(effectiveBranchId, response.data);
          return;
        } catch (error) {
          // A failed refresh is not a reason to lose the rules already held.
          console.error("Promotion bundle refresh failed", error);
        }
      }
      const cached = await getPromotionBundle(effectiveBranchId);
      if (!cancelled) setPromotionBundle(cached);
    })();
    return () => { cancelled = true; };
  }, [canUseServer, effectiveBranchId]);

  const promotionPreviewSignature = useMemo(() => JSON.stringify(cartItems.map((item) => ({
    itemId: item.itemId,
    batchId: item.batchId,
    qty: item.qty,
    qtyUnit: item.weightItem ? (item.qtyUnit || item.defaultUnit) : undefined,
    unitPrice: item.unitPrice,
    discountType: item.discountType || DISCOUNT_TYPES.NONE,
    discountValue: toNonNegativeNumber(item.discountValue),
    excludePromotions: !!item.promotionExcluded,
    customerId: customer?.id || null,
    billDiscount: toNonNegativeNumber(billDiscount),
    promotionCode: promotionCode || null,
  }))), [billDiscount, cartItems, customer?.id, promotionCode]);

  // Applies the preview, from the server or from the local engine, to the cart. The two
  // return the same shape on purpose, so the till renders an offline price exactly as it
  // renders an online one.
  const applyPromotionPreview = useCallback((data, fallbackBillDiscount) => {
    setBillPromotionPreview({
      billPromotionId: data?.billPromotionId || null,
      billPromotionName: data?.billPromotionName || "",
      billPromotionDiscountAmount: Number(data?.billPromotionDiscountAmount || 0),
      appliedBillDiscountAmount: Number(data?.appliedBillDiscountAmount ?? fallbackBillDiscount),
      billPromotionApplied: !!data?.billPromotionApplied,
      codeStatus: data?.codeStatus || null,
      bundleVersion: data?.bundleVersion || null,
      // Every bill-level promotion considered and what happened to it, so the cart can answer
      // "why isn't the discount coming off?" instead of only showing the winner.
      billDecisions: data?.billDecisions || [],
    });

    const previewItems = Array.isArray(data?.items) ? data.items : [];
    const responseHasBatchIdentity = previewItems.some((preview) => preview.batchId != null);
    setCartItems((currentItems) => {
      const usedPreviewIndexes = new Set();
      return currentItems.map((item) => {
        const itemKey = `${item.itemId}:${item.batchId ?? ""}`;
        let previewIndex = previewItems.findIndex((preview, index) => (
          !usedPreviewIndexes.has(index) &&
          `${preview.itemId}:${preview.batchId ?? ""}` === itemKey
        ));
        // Offline preview responses predate batchId. Preserve their itemId matching while
        // still consuming each response once, so duplicate cart lines cannot share a result.
        // Legacy/offline responses may omit batchId entirely. Never fall back when any
        // response carries batch identity, since duplicate item lines could differ by batch.
        if (previewIndex < 0 && !responseHasBatchIdentity) {
          previewIndex = previewItems.findIndex((preview, index) => (
            !usedPreviewIndexes.has(index) && String(preview.itemId) === String(item.itemId)
          ));
        }
        if (previewIndex < 0) return item;
        usedPreviewIndexes.add(previewIndex);
        const preview = previewItems[previewIndex];
        return {
          ...item,
          effectiveDiscountType: preview.discountType || item.discountType || DISCOUNT_TYPES.NONE,
          effectiveDiscountValue: Number(preview.discountValue || 0),
          promotionId: preview.promotionApplied ? preview.promotionId : null,
          promotionName: preview.promotionApplied ? preview.promotionName : "",
          promotionDiscountAmount: preview.promotionApplied ? Number(preview.promotionDiscountAmount || 0) : 0,
          promotionApplied: !!preview.promotionApplied,
          // What came off this whole line, promotion and manual discount together. The
          // engine's discountValue is per unit (per kg for a weighed item), which is the
          // wrong figure to show beside a line total.
          appliedDiscountAmount: Number(preview.appliedDiscountAmount || 0),
          effectiveLineTotal: Number(preview.finalLineTotal || 0),
          promotionDecisions: preview.decisions || [],
        };
      });
    });
  }, []);

  // Offline pricing runs synchronously off the cached bundle, no debounce, no request. A
  // promo code cannot be honoured here: validating and consuming one needs the server, and
  // five disconnected tills would each accept the same single-use code.
  useEffect(() => {
    if (canUseServer || queueCartActive || isFreeLocalSalesPlan || !effectiveBranchId || cartItems.length === 0) {
      return;
    }
    const result = previewOffline({
      bundle: promotionBundle,
      branchId: effectiveBranchId,
      customerId: customer ? customer.id : null,
      cartItems,
      allItems,
      billDiscount,
    });
    if (result) {
      applyPromotionPreview(result, billDiscount);
    } else {
      setBillPromotionPreview(null);
    }
    // allItems is a lookup, not an input to the price: re-running on a catalogue refresh
    // would rewrite the cart mid-sale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseServer, queueCartActive, isFreeLocalSalesPlan, effectiveBranchId, promotionPreviewSignature, promotionBundle]);

  const promotionPreviewGenerationRef = useRef(0);
  useEffect(() => {
    const generation = ++promotionPreviewGenerationRef.current;
    if (!canUseServer || queueCartActive || isFreeLocalSalesPlan || !effectiveBranchId || cartItems.length === 0) {
      setBillPromotionPreview(null);
      return undefined;
    }
    let cancelled = false;
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await promotionsAPI.preview({
          branchId: effectiveBranchId,
          customerId: customer ? customer.id : null,
          billDiscount,
          promotionCode: promotionCode || null,
          items: cartItems.map((item) => createOrderItemPayload(item, false)),
        });
        if (cancelled || generation !== promotionPreviewGenerationRef.current) return;
        applyPromotionPreview(response.data, billDiscount);
      } catch (error) {
        if (cancelled || generation !== promotionPreviewGenerationRef.current) return;
        console.error("Promotion preview failed", error);
        setBillPromotionPreview(null);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseServer, queueCartActive, isFreeLocalSalesPlan, effectiveBranchId, promotionPreviewSignature]);

  // A held table stores the cashier's own discount and nothing else. Resuming one copies what
  // is stored back into the line's manual discount, so a saved effective discount would be
  // read as a second cut on top of the promotion when the table is finally settled, and the
  // promotion is re-priced at that moment anyway, which is right: it may have ended since.
  const createPendingOrderPayload = (items = cartItems) => ({
    customerId: customer ? customer.id : null,
    billDiscount,
    note: "",
    items: items.map((item) => createOrderItemPayload(item, false)),
  });

  const savePendingDraft = async (tableId = selectedTableId, { silent = false } = {}) => {
    if (!tableId) {
      if (!silent) toast.error("Select a table first");
      return null;
    }

    if (cartItems.length === 0) {
      if (!silent) toast.error("Cart is empty");
      return null;
    }

    setSavingDraft(true);
    try {
      const response = await pendingOrdersAPI.saveForTable(tableId, createPendingOrderPayload());
      await refreshDiningState(myShift?.branchId, tableId);
      if (!silent) {
        toast.success(`Draft saved for ${response.data.tableName}`);
      }
      return response.data;
    } catch (error) {
      console.error(error);
      if (!silent) {
        toast.error(error?.response?.data?.message || "Failed to save draft");
      }
      throw error;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSelectTable = async (table) => {
    if (!table) return;

    setLoadingDraft(true);
    try {
      if (selectedTableId && Number(selectedTableId) !== Number(table.id) && cartItems.length > 0) {
        await savePendingDraft(selectedTableId, { silent: true });
      }

      setSelectedTableId(table.id);

      try {
        const response = await pendingOrdersAPI.getByTable(table.id);
        applyPendingOrderToCart(response.data);
      } catch (error) {
        if (error?.response?.status === 404) {
          clearSelectedTableDraft();
        } else {
          throw error;
        }
      }
    } catch (error) {
      console.error(error);
      toast.error(error?.response?.data?.message || "Failed to load table");
    } finally {
      setLoadingDraft(false);
      focusSearch();
    }
  };

  const handleSaleModeChange = async (nextMode) => {
    if (nextMode === saleMode) {
      return;
    }

    if (!canUseDining && nextMode === SALE_MODES.DINE_IN) {
      toast.error(diningUnavailableMessage);
      return;
    }

    if ((!canUseServer || queueCartActive) && nextMode === SALE_MODES.DINE_IN) {
      toast.error("Dine-in is not available while the current sale is in queue mode");
      return;
    }

    if (saleMode === SALE_MODES.TAKEAWAY && nextMode === SALE_MODES.DINE_IN) {
      if (cartDraftKey && cartItems.length > 0) {
        try {
          localStorage.setItem(cartDraftKey, JSON.stringify({
            heldId: resumedHeldIdRef.current,
            cartItems,
            customer,
            billDiscount,
            orderType,
            paidAmount,
            paymentMethod,
            promotionCode,
            loyaltyPoints,
            saleMode: SALE_MODES.TAKEAWAY,
            cartMode: activeCartMode || cartMode || (canUseServer && !isFreeLocalSalesPlan ? CART_MODES.ONLINE : CART_MODES.QUEUE),
            savedAt: new Date().toISOString(),
          }));
        } catch {
          toast.error("Could not save the Quick Sale cart before switching modes");
          return;
        }
      }
      clearCartState({ preserveDraft: true });
    }

    if (saleMode === SALE_MODES.DINE_IN && selectedTableId && cartItems.length > 0) {
      try {
        await savePendingDraft(selectedTableId, { silent: true });
      } catch (error) {
        return;
      }
      clearSelectedTableDraft();
      setSelectedTableId(null);
    }

    setSaleMode(nextMode);

    if (nextMode === SALE_MODES.TAKEAWAY) {
      setSelectedTableId(null);
    }
  };

  const selectPaymentMethod = (nextMethod) => {
    // Accept any configured active method, not just the original hardcoded four:
    // the backend list (paymentMethods) is the authority, with the static set as
    // the pre-load fallback so a tap during the first fetch is never dropped.
    const known = paymentMethods.length
      ? paymentMethods.some((m) => m.code === nextMethod)
      : salePaymentMethods.has(nextMethod);
    if (!known || nextMethod === paymentMethod) return;
    const config = paymentMethods.find((m) => m.code === nextMethod) || null;
    const cashLike = config ? config.includeInExpectedCash : nextMethod === "CASH";
    const credit = config ? config.allowsCredit : nextMethod === "CREDIT";
    setPaymentMethod(nextMethod);
    setOrderType(credit ? ORDER_TYPES.CREDIT : ORDER_TYPES.CASH);
    setBankReference("");
    setPaidAmount(credit ? 0 : cashLike ? roundToRupee(calculateTotal()) : roundToRupee(calculateTotal()));
  };

  const selectPrintDocumentType = (nextType) => {
    if (!saleDocumentTypes.has(nextType)) return;
    setPrintDocumentType(nextType);
  };

  const handleCheckout = () => {
    if (cartItems.length === 0) return toast.error("Cart is empty");
    if (!canSell) return toast.error(canUseServer && !isFreeLocalSalesPlan ? "No active shift. Cannot checkout." : "POS queue mode is not ready.");
    if (saleMode === SALE_MODES.DINE_IN && !selectedTableId) return toast.error("Select a table before checkout");
    // Points that price at nothing, below the scheme's minimum, or on a bill that cannot
    // absorb them, are refused by the server, which fails the whole sale. Better to say so
    if (canUseServer && loyaltyPoints > 0 && loyaltyDiscount <= 0) {
      return toast.error("Those points cannot be redeemed on this bill. Clear them or enter more.");
    }
    setPaymentError("");
    setPaidAmount(calculateTotal());
    setPaymentMethod("CASH");
    setBankReference("");
    setOrderType(ORDER_TYPES.CASH);
    setShowPayment(true);
  };

  const handlePrintBill = () => {
    if (cartItems.length === 0) return toast.error("Cart is empty");
    if (!effectiveBranchId) return toast.error("Select a branch before printing bill");

    const total = calculateTotal();
    const subTotal = cartItems.reduce((acc, item) => acc + calculateItemBaseTotal(item), 0);
    const effectiveBillDiscount = getEffectiveBillDiscount(subTotal);
    const storeName = user?.shopName || BRAND_NAME_UPPER;
    const branchName = effectiveBranch?.name || myShift?.branchName || `Branch ${effectiveBranchId}`;
    const branchAddress = effectiveBranch?.address || myShift?.branchAddress || "";
    const branchPhone = effectiveBranch?.phone || myShift?.branchPhone || "";
    const branchLogo = effectiveBranch?.logoUrl || myShift?.branchLogo || "";
    const cashierName = user?.name || user?.username || "Cashier";
    const resolvedTableName = saleMode === SALE_MODES.DINE_IN
      ? (selectedTable?.tableName || pendingOrdersByTable[Number(selectedTableId)]?.tableName || "")
      : "";
    const billData = {
      orderId: saleMode === SALE_MODES.DINE_IN && selectedTableId ? `TABLE-${selectedTableId}` : "CURRENT",
      invoiceNo: saleMode === SALE_MODES.DINE_IN && resolvedTableName ? resolvedTableName : "CURRENT BILL",
      documentType: "PRE_BILL",
      subTitle: "Unpaid Bill",
      subTotal,
      billDiscount: effectiveBillDiscount,
      netTotal: total,
      paidAmount: 0,
      dueAmount: total,
      paymentMethod: "UNPAID",
      orderType: "UNPAID",
      saleMode,
      tableName: resolvedTableName,
      customerName: customer?.name || "Walk-in Customer",
      customerPhone: customer?.phone || "",
      createdAt: new Date().toISOString(),
      branchName,
      branchAddress,
      branchPhone,
      branchLogo,
      cashierName,
      note: "Pre-bill",
    };
    const billItems = cartItems.map((item) => ({
      ...item,
      discountType: getEffectiveDiscountType(item),
      discountValue: getEffectiveDiscountValue(item),
      lineTotal: calculateCartItemTotal(item),
    }));

    printRef.current?.printOrder(
      billData,
      billItems,
      storeName,
      { branchName, branchAddress, branchPhone, branchLogo, cashierName },
      customer,
      receiptSettings
    );
  };

  const handleStockOverrideDialogClose = (confirmed) => {
    const resolver = stockOverrideResolverRef.current;
    stockOverrideResolverRef.current = null;
    setStockOverrideDialog(null);
    if (resolver) {
      resolver(confirmed);
    }
  };

  const requestStockOverrideConfirmation = (error) => new Promise((resolve) => {
    stockOverrideResolverRef.current = resolve;
    setStockOverrideDialog({
      message: getApiErrorMessage(error, "Stock is insufficient for this sale."),
      shortages: getStockOverrideShortages(error),
    });
  });

  const handlePrintKot = async () => {
    if (!kotEnabled) {
      toast.error("KOT is disabled in app configuration");
      return;
    }
    if (!canUseServer || queueCartActive) {
      toast.error("KOT printing is unavailable while the current sale is in queue mode");
      return;
    }

    if (saleMode === SALE_MODES.DINE_IN && !selectedTableId) {
      toast.error("Select a table first");
      return;
    }

    const pendingKotItems = getPendingKotItems();
    if (pendingKotItems.length === 0) {
      toast.error("No new kitchen items to print");
      return;
    }

    setPrintingKot(true);
    try {
      if (!kotPrintRef.current) {
        return;
      }

      let kotMeta;

      if (saleMode === SALE_MODES.DINE_IN) {
        const draft = await savePendingDraft(selectedTableId, { silent: true });
        if (!draft) {
          return;
        }

        kotMeta = {
          orderId: draft.id,
          customerName: customer?.name || draft.customerName || "Walk-in Customer",
          tableName: draft.tableName,
          saleMode: "DINE IN",
          createdAt: new Date().toISOString(),
          branchName: myShift?.branchName,
          cashierName: user?.name || user?.username || "Cashier",
        };
      } else {
        kotMeta = {
          orderId: "QUICK-SALE",
          customerName: customer?.name || "Walk-in Customer",
          saleMode: "TAKEAWAY",
          createdAt: new Date().toISOString(),
          branchName: myShift?.branchName,
          cashierName: user?.name || user?.username || "Cashier",
        };
      }

      kotPrintRef.current.printKot(
        kotMeta,
        pendingKotItems,
        user?.shopName || BRAND_NAME_UPPER,
        myShift,
        kotReceiptSettings
      );

      markKotPrinted(currentSessionKey);
      toast.success("KOT ready to print");
    } catch (error) {
      console.error(error);
      toast.error(error?.response?.data?.message || "Failed to print KOT");
    } finally {
      setPrintingKot(false);
    }
  };

  const handlePlaceOrder = async () => {
    const total = calculateTotal();
    const subTotal = cartItems.reduce((acc, item) => acc + calculateItemBaseTotal(item), 0);
    const effectiveBillDiscount = getEffectiveBillDiscount(subTotal);
    const kotItems = getKotEligibleItems(cartItems);
    const shouldPrintFullInvoice = printDocumentType === "INVOICE";
    const failCheckout = (message) => {
      setPaymentError(message);
      toast.error(message);
    };

    setPaymentError("");
    if (!effectiveBranchId) return failCheckout("Select a branch before checkout");
    const normalizedTotal = roundToRupee(total || 0);
    const normalizedPaidAmount = roundToRupee(paidAmount || 0);
    const creditAmount = getCheckoutCreditAmount(total);
    if (isCashLikeMethod && normalizedPaidAmount < normalizedTotal && !customer) {
      return failCheckout("Select customer to save the remaining balance as credit");
    }
    if (!isCashLikeMethod && !isCreditMethod && normalizedPaidAmount !== normalizedTotal) {
      return failCheckout(`${activePaymentConfig?.displayName || "This"} amount must equal the invoice total`);
    }
    if (activeReferencePolicy === "REQUIRED" && !bankReference.trim()) {
      return failCheckout(`Enter ${activeReferenceLabel.toLowerCase()} for this payment`);
    }
    if (isCreditMethod && normalizedPaidAmount !== 0) {
      return failCheckout("Credit sales cannot include a payment amount");
    }
    if (creditAmount > 0 && !customer) return failCheckout("Select customer for credit sale");
    const creditLimitMessage = getCreditLimitValidationMessage(total);
    if (creditLimitMessage) return failCheckout(creditLimitMessage);
    if (!shouldUseServerForCheckout && creditAmount > 0) return failCheckout("Queue mode supports fully paid cash sales only");
    if (!shouldUseServerForCheckout && !isCashLikeMethod) return failCheckout("Queue mode supports cash sales only");
    if (!shouldUseServerForCheckout && saleMode !== SALE_MODES.TAKEAWAY) return failCheckout("Queue mode supports takeaway sales only");
    const saleOrderType = isCreditMethod ? ORDER_TYPES.CREDIT : ORDER_TYPES.CASH;
    const paymentAmount = isCashLikeMethod ? normalizedPaidAmount
      : isCreditMethod ? 0
      : normalizedTotal;
    const trimmedBankReference = activeReferencePolicy !== "NONE" ? bankReference.trim() : "";
    setLoading(true);
    try {
      // One key per checkout attempt, held until the sale is actually banked.
      // Every retry of this checkout, a second click, a stock override, a
      // resend after a lost reply, carries the same key, so the sale is
      // recorded once and replayed for the rest. setLoading() cannot do this
      // job: React state is asynchronous, so a fast double-click runs this
      // handler twice before the button re-renders as disabled.
      if (!checkoutIdempotencyKeyRef.current) {
        checkoutIdempotencyKeyRef.current = window.crypto.randomUUID();
      }
      const checkoutIdempotencyKey = checkoutIdempotencyKeyRef.current;

      // navigator.onLine only reports that a network interface is up. Confirm the SERVER
      // answers before committing the sale to it, a shop with a live router and a dead
      // ISP reads as fully online, so checkout went out, failed, and the sale died in a
      // toast instead of going to the queue that exists for exactly this.
      let useServerForThisCheckout = shouldUseServerForCheckout;
      if (useServerForThisCheckout && !(await isServerReachable())) {
        useServerForThisCheckout = false;
        setServerUnreachable(true);

        // Only a fully paid cash takeaway can be queued; the rest need server state the
        // browser does not have, so those genuinely cannot proceed.
        if (creditAmount > 0 || paymentMethod !== "CASH" || saleMode !== SALE_MODES.TAKEAWAY) {
          failCheckout("Cannot reach the server. Only fully paid cash takeaway sales can be saved offline.");
          return;
        }
        toast("Server unreachable. Saving this sale to the offline queue.");
      }

      // Which discount the server is told about, and it is not a detail.
      //
      // Online the server prices the sale itself, from the same engine the preview used: it
      // takes the cashier's own discount off and then stacks the promotion on top. Handing it
      // the effective discount, which already has the promotion inside it, makes it take the
      // promotion off a second time, so the till charges 90 on a 100 line and the books record
      // 81. Offline is the opposite case: the till priced the sale, the customer has paid and
      // holds the receipt, and the server records that price as given rather than re-deriving
      // one from promotions that may have changed since.
      const orderItems = cartItems.map(
        (item) => createOrderItemPayload(item, !useServerForThisCheckout)
      );
      const orderData = {
        branchId: effectiveBranchId,
        orderType: saleOrderType,
        saleMode,
        tableId: saleMode === SALE_MODES.DINE_IN ? selectedTableId : null,
        customerId: customer ? customer.id : null,
        billDiscount,
        promotionCode: promotionCode || null,
        // Online only, a disconnected till cannot check a balance, and two of them would each
        // spend the same points.
        loyaltyPointsToRedeem: canUseServer ? loyaltyPoints : 0,
        paidAmount: paymentAmount,
        paymentMethod,
        items: orderItems,
        note: "",
      };
      if (isCashLikeMethod) orderData.tenderedAmount = normalizedPaidAmount;
      if (activeReferencePolicy !== "NONE") orderData.bankReference = trimmedBankReference;

      if (!useServerForThisCheckout) {
        // Reused, not regenerated: offlineSales is keyed by clientSaleId and
        // written with put(), so a double-click overwrites the same queued row
      const clientSaleId = checkoutIdempotencyKey;
      // Local wall-clock, NOT toISOString(): that converts to UTC first, so a sale
      // made after midnight Colombo-time carried yesterday's date, and the Z suffix
      // on the push made the backend store the time 5h30m early (see the Jackson
      // lenient-instant fix on the backend). An offset-less local string is what
      // both sides of the queue contract now mean by "when this sale happened".
      const soldAt = localDateTimeStamp();
      const storeName = user?.shopName || BRAND_NAME_UPPER;
        const branchName = effectiveBranch?.name || myShift?.branchName || `Branch ${effectiveBranchId}`;
        const branchAddress = effectiveBranch?.address || myShift?.branchAddress || "";
        const branchPhone = effectiveBranch?.phone || myShift?.branchPhone || "";
        const branchLogo = effectiveBranch?.logoUrl || myShift?.branchLogo || "";
        const cashierName = user?.name || user?.username || "Cashier";
        const customerName = customer?.name || "Walk-in Customer";
        if (!offlineInvoiceNoRef.current) {
          offlineInvoiceNoRef.current = await nextOfflineInvoiceNo(effectiveBranchId);
        }
        const offlineInvoiceNo = offlineInvoiceNoRef.current;
        const receiptCartItems = cartItems.map((item) => ({
          ...item,
          discountType: getEffectiveDiscountType(item),
          discountValue: getEffectiveDiscountValue(item),
          lineTotal: calculateCartItemTotal(item),
        }));
        const receiptOrderData = {
          orderId: clientSaleId,
          invoiceNo: offlineInvoiceNo,
          subTotal,
          billDiscount: effectiveBillDiscount,
          promotionDiscountTotal: receiptCartItems.reduce(
            (sum, item) => sum + Number(item?.promotionDiscountAmount || 0),
            0
          ),
          netTotal: total,
          paidAmount,
          paymentMethod: orderData.paymentMethod,
          orderType: orderData.orderType,
          dueAmount: creditAmount,
          saleMode,
          customerName,
          customerPhone: customer?.phone || "",
          createdAt: soldAt,
          branchName,
          branchAddress,
          branchPhone,
          branchLogo,
          cashierName,
          note: isFreeLocalSalesPlan ? "Local FREE sale" : "Offline queued sale",
        };
        // Shared by the queued row and by the cached-stock decrement below, so the
        // quantities that get imported and the quantities that leave the local cache
        // can never disagree.
        const offlineItemsPreview = cartItems.map((item) => ({
          itemId: item.itemId,
          itemName: item.name,
          batchId: item.batchId,
          qty: item.qty,
          qtyUnit: item.weightItem ? (item.qtyUnit || item.defaultUnit) : item.defaultUnit,
        }));
        await addOfflineSale({
          clientSaleId,
          tenantId: getModuleState().tenantId,
          invoiceNo: offlineInvoiceNo,
          localOnly: isFreeLocalSalesPlan,
          branchId: effectiveBranchId,
          branchName,
          cashierUserId: user?.userId,
          cashierName,
          total,
          itemCount: cartItems.length,
          customerName,
          createdAt: soldAt,
          offlineSoldAt: soldAt,
          lastError: null,
          itemsPreview: offlineItemsPreview,
          printPayload: {
            orderData: receiptOrderData,
            cartItems: receiptCartItems,
            storeName,
            customerData: customer,
            shiftData: {
              branchName,
              branchAddress,
              branchPhone,
              branchLogo,
              cashierName,
            },
            receiptSettings: receiptSettings || null,
          },
          payload: {
            ...orderData,
            clientSaleId,
            // The number already printed on the customer's receipt, and the cashier who
            // actually took the money. The server keeps both rather than substituting
            // the importer and a freshly generated number.
            invoiceNo: offlineInvoiceNo,
            offlineCashierUserId: user?.userId,
            offlineSoldAt: soldAt,
            // What this till priced with, and what it decided. The server banks the price as
            // charged and records the attribution rather than re-pricing. See the note on
            // the offline path in OrderService.
            promotionBundleVersion: billPromotionPreview?.bundleVersion || promotionBundle?.version || null,
            billPromotionId: billPromotionPreview?.billPromotionApplied ? billPromotionPreview.billPromotionId : null,
            billPromotionName: billPromotionPreview?.billPromotionApplied ? billPromotionPreview.billPromotionName : null,
            billPromotionDiscountAmount: billPromotionPreview?.billPromotionApplied
              ? Number(billPromotionPreview.billPromotionDiscountAmount || 0)
              : 0,
            items: cartItems.map((item) => createOrderItemPayload(item, true)),
          },
        });
        if (isFreeLocalSalesPlan) {
          setFreeLocalSalesSummary(await getFreeLocalSalesSummary());
        } else {
          // The queue write alone left cached stock untouched, so the next sale of this
          // item saw the same units again and a cashier could sell three units thirty
          // times. FREE plans are skipped: their stock is unmanaged by design.
          await applyOfflineStockUsage(effectiveBranchId, offlineItemsPreview);
          await fetchProducts(effectiveBranchId);
        }

        if (configuration.printReceiptAfterCheckout !== false && printRef.current) {
          printRef.current.printOrder(
            receiptOrderData,
            receiptCartItems,
            storeName,
            {
              branchName,
              branchAddress,
              branchPhone,
              branchLogo,
              cashierName,
            },
            customer,
            receiptSettings
          );
        }

        toast.success(isFreeLocalSalesPlan ? "Sale saved locally" : "Sale saved to offline queue");
        // The sale is banked, the next checkout is a genuinely new one.
        checkoutIdempotencyKeyRef.current = null;
        offlineInvoiceNoRef.current = null;
        clearCartState();
        return;
      }

      let response;
      try {
        response = await ordersAPI.create(orderData, checkoutIdempotencyKey);
      } catch (error) {
        if (isStockOverrideRequiredError(error) && error?.response?.data?.overrideAvailable) {
          const confirmed = await requestStockOverrideConfirmation(error);
          if (!confirmed) {
            throw error;
          }
          response = await ordersAPI.create({
            ...orderData,
            allowStockOverride: true,
            stockOverrideReason: "POS stock shortage override",
          }, checkoutIdempotencyKey);
          toast.success("Stock override applied");
        } else {
          throw error;
        }
      }
      // A completed order is the strongest possible proof the server is up, so the next
      // checkout can skip its probe entirely.
      markServerReachable();
      toast.success(`Order ${response.data.invoiceNo} success!`);

      const storeName = user?.shopName || BRAND_NAME_UPPER;
      const branchName = response.data.branchName || myShift?.branchName || effectiveBranch?.name;
      const branchAddress = response.data.branchAddress || myShift?.branchAddress || "";
      const branchPhone = response.data.branchPhone || myShift?.branchPhone || "";
      const branchLogo = response.data.branchLogo || myShift?.branchLogo || "";
      const cashierName = user?.name || user?.username || "Cashier";
      const customerName = customer?.name || response.data.customerName || "Walk-in Customer";
      const resolvedTableName = saleMode === SALE_MODES.DINE_IN
        ? (selectedTable?.tableName || pendingOrdersByTable[Number(selectedTableId)]?.tableName || "")
        : "";
      const responsePaidAmount = Number(response.data?.paidAmount ?? orderData.paidAmount);
      const responseDueAmount = Number(response.data?.dueAmount ?? creditAmount);
      const responsePaymentMethod = response.data?.paymentMethod || orderData.paymentMethod;
      const responseChangeAmount = response.data?.changeAmount;
      const hasServerChangeAmount = responseChangeAmount !== null
        && responseChangeAmount !== undefined
        && Number.isFinite(Number(responseChangeAmount));
      const printData = {
        orderId: response.data.id || response.data.invoiceNo,
        invoiceNo: response.data.invoiceNo,
        subTotal,
        // The server's figure, not the typed one: it is what was charged and what a reprint
        // from the sales history will show, and the two slips must never disagree.
        billDiscount: Number(response.data?.billDiscount ?? billDiscount),
        promotionDiscountTotal: Number(response.data?.promotionDiscountTotal || response.data?.billPromotionDiscountAmount || 0),
        netTotal: response.data.grandTotal ?? total,
        paidAmount: responsePaidAmount,
        dueAmount: responseDueAmount,
        paymentMethod: responsePaymentMethod,
        orderType: responseDueAmount > 0 && responsePaidAmount > 0
          ? `${responsePaymentMethod} + CREDIT`
          : (response.data.orderType || saleOrderType),
        // What the customer handed over; the slip's "Paid" line is this, not the amount
        // applied to the bill, which paidAmount is capped to.
        ...(response.data?.tenderedAmount !== null && response.data?.tenderedAmount !== undefined
          ? { tenderedAmount: Number(response.data.tenderedAmount) }
          : {}),
        ...(hasServerChangeAmount ? { changeAmount: Number(responseChangeAmount) } : {}),
        ...(response.data?.bankReference ? { bankReference: response.data.bankReference } : {}),
        saleMode,
        tableName: resolvedTableName,
        customerName,
        customerPhone: customer?.phone || "",
        createdAt: response.data.createdAt,
        // What the sale did to the customer's points. The balance is the server's, as at this
        // sale, so the slip and a reprint of it never disagree.
        loyaltyPointsEarned: Number(response.data?.loyaltyPointsEarned || 0),
        loyaltyPointsRedeemed: Number(response.data?.loyaltyPointsRedeemed || 0),
        loyaltyDiscountAmount: Number(response.data?.loyaltyDiscountAmount || 0),
        loyaltyPointsBalance: Number(response.data?.loyaltyPointsBalance || 0),
        branchName,
        branchAddress,
        branchPhone,
        branchLogo,
        cashierName,
        note: "",
      };

      // The slip prints the lines as the server priced them, matched to the cart by position
      // (the server keeps the order and a cart can hold one item twice on two batches). Raw
      // cart rows carried no lineTotal, so the printer fell back to the typed discount and a
      // weighed line with an offer on it could print a different amount than the till showed.
      const serverItems = Array.isArray(response.data?.items) ? response.data.items : [];
      const receiptItems = cartItems.map((item, index) => {
        const priced = serverItems[index];
        const samePriced = priced && Number(priced.itemId) === Number(item.itemId);
        return {
          ...item,
          discountType: getEffectiveDiscountType(item),
          discountValue: getEffectiveDiscountValue(item),
          lineTotal: samePriced ? Number(priced.lineTotal) : calculateCartItemTotal(item),
          promotionDiscountAmount: samePriced
            ? Number(priced.promotionDiscountAmount || 0)
            : Number(item.promotionDiscountAmount || 0),
          promotionName: samePriced ? (priced.promotionName || "") : (item.promotionName || ""),
        };
      });

      // One document per sale: the thermal slip, or the A4 invoice when the
      // cashier picked it. The KOT below is a kitchen workflow, not the customer
      // copy, and still prints on its own trigger.
      if (configuration.printReceiptAfterCheckout !== false
        && !shouldPrintFullInvoice
        && printRef.current) {
        printRef.current.printOrder(printData, receiptItems, storeName, myShift, customer, receiptSettings);
      }

      if (shouldPrintFullInvoice && invoicePrintRef.current) {
        invoicePrintRef.current.printInvoice(printData, receiptItems, storeName, myShift, customer, receiptSettings);
      }

      const pendingKotItems = saleMode === SALE_MODES.TAKEAWAY ? getPendingKotItems() : kotItems;

      if (kotEnabled && saleMode === SALE_MODES.TAKEAWAY && pendingKotItems.length > 0 && kotPrintRef.current) {
        kotPrintRef.current.printKot(
          {
            orderId: response.data.id || response.data.invoiceNo,
            invoiceNo: response.data.invoiceNo,
            customerName: customer?.name || response.data.customerName || "Walk-in Customer",
            saleMode: "TAKEAWAY",
            createdAt: response.data.createdAt,
            branchName,
            branchAddress,
            branchPhone,
            branchLogo,
            cashierName,
          },
          pendingKotItems,
          storeName,
          myShift,
          kotReceiptSettings
        );
        markKotPrinted(currentSessionKey);
      }

      if (saleMode === SALE_MODES.DINE_IN && selectedTableId) {
        delete kotPrintedQuantitiesRef.current[currentSessionKey];
        await refreshDiningState(myShift.branchId, null);
        setSelectedTableId(null);
      }

      // Refresh the grid's stock counts in the background. The sale is already
      // banked and the receipt is on its way to the printer; awaiting this held
      // the cart open for the length of a product reload, and a failed refresh
      // surfaced as a "Failed" toast on a sale that had in fact succeeded.
      fetchProducts(effectiveBranchId).catch(() => {});

      // The order is banked, the next checkout is a genuinely new one. The offline
      // number is cleared too: a checkout that queued a number and then completed
      // online must not leave it behind for a later sale to reuse.
      checkoutIdempotencyKeyRef.current = null;
      offlineInvoiceNoRef.current = null;

      clearCartState();

    } catch (error) {
      const message = getApiErrorMessage(error, "Failed");
      setPaymentError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  useKeyboard("F4", () => setShowCustomerSelect(true));
  useKeyboard("F9", handleCheckout);
  useKeyboard("F1", () => showPayment && selectPaymentMethod("CASH"));
  useKeyboard("F2", () => showPayment && shouldUseServerForCheckout && selectPaymentMethod("CREDIT"));

  // Bound only while the payment overlay is up. Registering it page-wide would
  // preventDefault the Enter a barcode scanner sends to terminate a scan.
  useKeyboard("Enter", handlePlaceOrder, { enabled: showPayment && !loading });

  const hasKotItems = getKotEligibleItems(cartItems).length > 0;
  const pendingKotItemsCount = getPendingKotItems().length;
  const canPrintKot = saleMode === SALE_MODES.DINE_IN
    ? !!selectedTableId && pendingKotItemsCount > 0
    : pendingKotItemsCount > 0;
  const cartSummary = saleMode === SALE_MODES.DINE_IN
    ? selectedTable
      ? `${selectedTable.tableName} • ${pendingOrdersByTable[Number(selectedTable.id)]?.customerName || "Walk-in Customer"}`
      : "Dine-In • Select a table"
    : "Takeaway / Quick Sale";
  const checkoutLabel = !shouldUseServerForCheckout
    ? (isFreeLocalSalesPlan ? "Save Sale (F9)" : "Save to Queue (F9)")
    : (saleMode === SALE_MODES.DINE_IN ? "Checkout Table (F9)" : "Checkout (F9)");

  const branchLabel = myShift?.branchName || effectiveBranch?.name || effectiveBranchId;
  const checkoutTotal = calculateTotal();
  const checkoutCreditError = getCreditLimitValidationMessage(checkoutTotal);
  const checkoutError = paymentError || checkoutCreditError;

  if (loadingShift && cartItems.length === 0) {
    return <div className="h-full flex items-center justify-center"><LoadingSpinner text={canUseServer ? "Checking your shift..." : "Loading POS queue mode..."} /></div>;
  }

  return (
    <div className="page-enter flex h-full flex-col gap-1 overflow-y-auto bg-slate-100 p-1 font-sans text-slate-800 custom-scrollbar lg:gap-2 lg:overflow-hidden lg:p-2">

      {/* The offline state has to be unmissable. The two indicators that existed before
          both hid themselves below a breakpoint, the queue-mode line inside `hidden
          sm:block`, the header pill inside `hidden md:inline-flex`, so a tablet-width
          terminal showed nothing at all while queueing sales. This banner is always on. */}
      {!shouldUseServerForCheckout ? (
        <div className="flex flex-shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-warning-border bg-warning-soft px-3 py-2 text-warning lg:rounded-2xl lg:px-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
            <WifiOff size={14} />
            {isFreeLocalSalesPlan ? "Local mode" : "Offline. Queue mode"}
          </span>
          <span className="text-xs font-medium">
            {isFreeLocalSalesPlan
              ? `FREE package active. Today local: ${formatCurrency(freeLocalSalesSummary.total)} (${freeLocalSalesSummary.count})`
              : "Cash takeaway only. This sale stays on this device until you import it."}
          </span>
          {!isFreeLocalSalesPlan && queuePressure.count > 0 ? (
            <Link
              to="/offline-sales"
              className="ml-auto rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-bold text-warning transition hover:bg-warning-soft"
            >
              {queuePressure.count} waiting to sync
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Offline mode is a bounded promise: cash takeaway sales through a SHORT outage,
          on one terminal, in one browser profile that nothing backs up. Past these
          numbers the honest thing is to say so rather than let it keep looking fine. */}
      {!isFreeLocalSalesPlan && (queuePressure.count >= 50 || queuePressure.ageHours >= 6) ? (
        <div className="flex flex-shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-danger lg:rounded-2xl lg:px-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
            <AlertTriangle size={14} />
            Sync overdue
          </span>
          <span className="text-xs font-medium">
            {queuePressure.count} sale{queuePressure.count === 1 ? "" : "s"} unsynced
            {queuePressure.ageHours >= 1
              ? `, oldest ${Math.floor(queuePressure.ageHours)}h ago`
              : ""}
            . These exist only on this PC until they reach the server. Reconnect soon, or
            export them from the queue page.
          </span>
          <Link
            to="/offline-sales"
            className="ml-auto rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-bold text-danger transition hover:bg-danger-soft"
          >
            Open queue
          </Link>
        </div>
      ) : null}

      {/* min-h-0: without it the row's automatic minimum size is its content's, so
          the panel below sized to every tile and the page scrolled instead of the
          grid. With it the row is exactly the free height and the grid scrolls. */}
      <div className="flex min-h-0 flex-1 flex-col gap-1 lg:h-full lg:flex-row lg:gap-2 lg:overflow-hidden">
        <div className="sales-surface sales-panel-enter flex flex-1 min-w-0 flex-shrink-0 flex-col overflow-hidden rounded-xl lg:h-full lg:flex-1 lg:rounded-2xl relative" style={{ animationDelay: "90ms" }}>

          <header className="page-section-enter flex flex-shrink-0 flex-col gap-2 border-b border-slate-100 bg-white px-2 py-2 lg:px-4 lg:py-3" style={{ animationDelay: "140ms" }}>
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
              <div className="hidden min-w-0 sm:block lg:block">
                <h1 className="sales-header-title text-sm lg:text-xl font-bold text-slate-800">
                  New Sale <span className="sales-header-title-branch">{branchLabel ? `(Branch: ${branchLabel})` : ""}</span>
                </h1>
              </div>
              <div className="flex items-center flex-1 lg:flex-none lg:w-1/3 w-full">
                <div className="relative flex-1">
                  <Search className="absolute left-3 lg:left-4 top-1/2 -translate-y-1/2 text-slate-600 w-3.5 h-3.5 lg:w-4 lg:h-4" />
                  <input aria-label="Search barcode or name"
                    ref={searchInputRef}
                    type="text"
                    placeholder="Search barcode or name"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    disabled={!canSell}
                    className="w-full pl-8 lg:pl-10 pr-3 lg:pr-4 py-1.5 lg:py-2.5 rounded-lg lg:rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-accent transition-all text-xs lg:text-sm disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
              {canUseDining && (
                <div className="sales-mode-toggle inline-flex rounded-xl bg-slate-100 p-1 sales-panel-hover">
                  <button
                    type="button"
                    onClick={() => handleSaleModeChange(SALE_MODES.TAKEAWAY)}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${saleMode === SALE_MODES.TAKEAWAY ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                      }`}
                  >
                    <ShoppingBag size={16} />
                    Quick Sale
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaleModeChange(SALE_MODES.DINE_IN)}
                    disabled={!canUseServer || queueCartActive}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${saleMode === SALE_MODES.DINE_IN ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                      }`}
                  >
                    <UtensilsCrossed size={16} />
                    Dine In
                  </button>
                </div>
              )}

              {saleMode === SALE_MODES.TAKEAWAY && configuration.quickSaleHeldBillsEnabled && effectiveBranchId ? (
                <div className="inline-flex w-fit flex-shrink-0 items-center gap-1 rounded-xl bg-slate-100 p-1 sales-panel-hover">
                  {Array.from({ length: quickSaleSlotCount }, (_, index) => index + 1).map((slot) => {
                    const isActive = quickSaleSlot === slot;
                    let hasDraft = isActive && cartItems.length > 0;
                    try {
                      if (!isActive) {
                        const rawDraft = localStorage.getItem(getCartDraftKey(user?.userId || user?.id, effectiveBranchId, SALE_MODES.TAKEAWAY, slot));
                        const draft = JSON.parse(rawDraft || "null");
                        hasDraft = Array.isArray(draft?.cartItems) && draft.cartItems.length > 0;
                      }
                    } catch { /* storage unavailable or malformed draft */ }
                    return (
                      <button key={slot} type="button" onClick={() => switchQuickSaleSlot(slot)} aria-label={`Quick Sale slot ${slot}`} aria-pressed={isActive}
                        className={`relative inline-flex h-9 min-w-9 flex-shrink-0 items-center justify-center rounded-lg px-2 text-sm font-semibold transition ${isActive ? "bg-white shadow-sm" : "hover:bg-white/70"} ${hasDraft ? "text-accent" : isActive ? "text-slate-900" : "text-slate-500"}`}>
                        {slot}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <div className="ml-auto flex items-center gap-2 lg:gap-3">
                {saleMode === SALE_MODES.DINE_IN ? (
                  <div className="text-xs font-medium text-slate-500">
                    {selectedTable ? `Selected: ${selectedTable.tableName}` : "Select a table to load or save a draft bill"}
                  </div>
                ) : null}
                {categories.length > 4 ? (
                  /* Below lg the strip is swiped, and two round buttons eating its
                     width were the only thing between the chips and full bleed. */
                  <div className="hidden items-center gap-1.5 lg:flex lg:gap-2">
                    <button
                      type="button"
                      onClick={() => scrollCategories("left")}
                      disabled={!categoryScroll.canLeft}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-30 lg:h-9 lg:w-9"
                      aria-label="Scroll categories left"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollCategories("right")}
                      disabled={!categoryScroll.canRight}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-30 lg:h-9 lg:w-9"
                      aria-label="Scroll categories right"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </header>

          {saleMode === SALE_MODES.DINE_IN ? (
            <div className="page-section-enter border-b border-slate-100 bg-white px-2 py-2 lg:px-6 lg:py-4" style={{ animationDelay: "180ms" }}>
              <div className="mb-3 flex items-center justify-between">
                <div className="text-sm font-semibold text-slate-800">Dining Tables</div>
                <button
                  type="button"
                  onClick={() => refreshDiningState(myShift?.branchId)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  <RefreshCw size={14} />
                  Refresh
                </button>
              </div>

              {loadingDiningState || loadingDraft ? (
                <div className="py-6">
                  <LoadingSpinner text={loadingDraft ? "Loading table draft..." : "Loading tables..."} />
                </div>
              ) : diningTables.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                  No dining tables configured for this branch.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-5">
                  {diningTables.map((table) => {
                    const pending = pendingOrdersByTable[Number(table.id)];
                    const isSelected = Number(selectedTableId) === Number(table.id);
                    const displayCustomer = isSelected
                      ? (customer?.name || pending?.customerName || "Walk-in Customer")
                      : (pending?.customerName || "Walk-in Customer");
                    const displayTotal = isSelected && cartItems.length > 0
                      ? calculateTotal()
                      : Number(pending?.grandTotal || 0);

                    return (
                      <button
                        key={table.id}
                        type="button"
                        onClick={() => handleSelectTable(table)}
                        className={`sales-panel-hover rounded-xl border px-3 py-3 text-left transition ${isSelected
                          ? "border-accent bg-accent-soft shadow-sm"
                          : "border-slate-200 bg-slate-50 hover:border-slate-300"
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900">{table.tableName}</div>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-bold uppercase ${table.status === "OCCUPIED"
                            ? "bg-warning-soft text-warning"
                            : "bg-success-soft text-success"
                            }`}>
                            {table.status}
                          </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500">
                          <div>{displayCustomer}</div>
                          <div className="mt-1 font-semibold text-slate-700">{formatCurrency(displayTotal)}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          <div className="page-section-enter flex-shrink-0 border-b border-slate-100 bg-white px-2 py-1.5 lg:px-4 lg:py-2.5" style={{ animationDelay: "220ms" }}>
            <div
              ref={categoryScrollRef}
              onScroll={updateCategoryScroll}
              className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-0.5 lg:gap-2 lg:pb-0"
            >
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  disabled={!canSell}
                  className={`px-3 lg:px-5 py-1 lg:py-2 rounded-md lg:rounded-lg whitespace-nowrap text-xs lg:text-sm font-semibold transition-all ${activeCategory === cat
                    ? "bg-accent text-white shadow-sm lg:shadow-md shadow-slate-200"
                    : "bg-slate-50 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                    }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div ref={gridScrollRef} className="flex-1 overflow-y-auto bg-slate-50 p-1.5 custom-scrollbar lg:p-3">
            {!canSell ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-600">
                <Lock className="mb-2 lg:mb-4 opacity-30 w-8 h-8 lg:w-12 lg:h-12" />
                <p className="text-sm lg:text-lg font-medium text-center">
                  {canUseServer ? "Open a shift to view items" : "Select a branch online first to cache items for queue mode"}
                </p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-600">
                <Search className="mb-2 lg:mb-4 opacity-30 w-8 h-8 lg:w-12 lg:h-12" />
                <p className="text-sm lg:text-lg font-medium text-center">No items found</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 lg:grid-cols-4 lg:gap-3 xl:grid-cols-4 2xl:grid-cols-5">
                {visibleItems.map((item, index) => {
                  const unlimitedStockItem = isUnlimitedStockItem(item);
                  const stockQty = getSellableStockBaseQty(item);
                  const isOutOfStock = !unlimitedStockItem && stockQty <= 0;
                  const canSelectOutOfStock = isOutOfStock && stockOverrideCanProceed;
                  const tileDisabled = isOutOfStock && !canSelectOutOfStock;
                  const stockLabel = item.stockUnmanaged
                    ? "Available"
                    : item.itemType === ItemType.RECIPE
                      ? "Recipe"
                      : formatStockDisplay(item);

                  return (
                    <div
                      key={item.id}
                      onClick={() => !tileDisabled && addToCart(item)}
                      style={{ animationDelay: `${240 + (index % 12) * 32}ms` }}
                      className={`sales-product-tile sales-panel-hover group relative flex min-h-[144px] flex-col rounded-lg border border-slate-200 bg-white px-2 py-3 text-center transition-all lg:min-h-[164px] lg:rounded-xl lg:px-4 lg:py-3 ${!tileDisabled
                        ? "hover:shadow-md cursor-pointer active:scale-95"
                        : "cursor-not-allowed opacity-90"
                        }`}
                    >
                      <div className="absolute top-1 right-1 lg:top-2 lg:right-2 flex max-w-[calc(100%-0.75rem)] flex-col items-end gap-1">
                        {item.itemType === ItemType.SERVICE ? (
                          <span className="tile-badge px-1 py-[1px] bg-info-soft text-info text-[10px] font-bold rounded border border-info-border uppercase leading-4">Service</span>
                        ) : item.itemType === ItemType.RECIPE && !isOutOfStock ? (
                          <span className="tile-badge px-1 py-[1px] bg-danger-soft text-danger text-[10px] font-semibold rounded border border-danger-border uppercase leading-4">
                            {item.isKotEnabled ? "Recipe • KOT" : "Recipe"}
                          </span>
                        ) : isOutOfStock ? (
                          <span className={`tile-badge px-1 py-[1px] text-[10px] font-bold rounded border uppercase leading-4 ${canSelectOutOfStock
                            ? "border-warning-border bg-warning-soft text-warning"
                            : "border-danger-border bg-danger-soft text-danger"
                            }`}>
                            {canSelectOutOfStock ? "Override" : "Out"}
                          </span>
                        ) : (
                          <span className="tile-badge px-1 lg:px-1.5 py-[1px] bg-success-soft text-success text-[10px] font-bold rounded border border-success-border leading-4">{stockLabel}</span>
                        )}
                      </div>

                      <div className="mt-1.5 flex h-8 w-8 items-center justify-center self-center rounded-full bg-slate-50 lg:mt-1.5 lg:h-10 lg:w-10">
                        <ChefHat className={`w-4 h-4 lg:w-6 lg:h-6 ${tileDisabled ? "text-slate-200" : "text-slate-600"}`} />
                      </div>
                      <div className="mt-auto flex w-full flex-col items-center gap-0.5 pt-2">
                        <h3 className="h-[2.3rem] overflow-hidden text-xs font-medium leading-[1.15rem] text-slate-700 line-clamp-2 break-all lg:h-[2.7rem] lg:text-[13px] lg:leading-[1.35rem] lg:line-clamp-2">
                          {item.name}
                        </h3>
                        {item.altName && <p className="text-xs leading-tight text-slate-600 line-clamp-1 lg:text-xs">{item.altName}</p>}
                        <p className="text-xs font-bold text-accent lg:text-[14px]">{item.itemType === ItemType.SERVICE && item.sellingPrice === 0 ? "Open Price" : formatCurrency(item.sellingPrice)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {/* The foot of the list: what is drawn against what was found, and the marker
                that pulls in the next batch. Only ever shown when there is more to draw. */}
            {canSell && visibleCount < filteredItems.length ? (
              <div ref={gridSentinelRef} className="py-4 text-center text-xs text-slate-500">
                Showing {visibleItems.length} of {filteredItems.length} items. Keep scrolling, or search to narrow
              </div>
            ) : null}
          </div>
        </div>
        <PanelResizeHandle
          onMouseDown={handleResizeStart}
          isResizing={isResizingPanels}
          minHeightClassName="min-h-full"
        />
        {/* The cart lines live in this page's state, not in <Cart>. Boxing the panel
            off means a render fault here is recoverable, "Try again" remounts the
            cart with the sale intact instead of losing it to a full reload. */}
        <ErrorBoundary
          variant="section"
          title="The cart stopped responding"
          description="Nothing has been charged. Load the cart again to carry on with this sale."
        >
        {/* The dragged width is a DESKTOP measurement: it sizes the cart as a side panel
            next to the item grid. Below lg the two stack, and applying it there left the
            cart 470px wide under a full-width grid, visibly mismatched, with dead space
            beside it. Carried as a custom property so the cap only lands at lg and up,
            where the resize handle it comes from actually exists (hidden below that). */}
        <div
          ref={cartPanelRef}
          className={`sales-surface sales-panel-enter hidden w-full min-w-0 flex-shrink-0 flex-col h-max rounded-xl transition-opacity duration-300 lg:flex lg:h-full lg:w-[var(--cart-w)] lg:overflow-hidden lg:rounded-2xl ${!canSell ? "pointer-events-none opacity-50 grayscale" : ""}`}
          style={{ "--cart-w": `min(100%, ${cartPanelWidth}px)`, animationDelay: "130ms" }}
        >
          <Cart
            items={cartItems}
            customer={customer}
            setCustomer={setCustomer}
            onUpdateQty={updateQuantity}
            onUpdatePrice={updateUnitPrice}
            onRemoveItem={removeItem}
            onInlineDiscount={handleInlineDiscount}
            onRemovePromotion={removePromotion}
            onRestorePromotion={restorePromotion}
            onUpdateQtyUnit={updateQtyUnit}
            onUpdateWarranty={updateWarranty}
            warrantyOptions={warrantyOptions}
            warrantyEnabled={canAddWarranty}
            billDiscount={billDiscount}
            setBillDiscount={setBillDiscount}
            promotionCode={promotionCode}
            setPromotionCode={setPromotionCode}
            codeStatus={billPromotionPreview?.codeStatus || null}
            loyaltyPoints={loyaltyPoints}
            setLoyaltyPoints={setLoyaltyPoints}
            loyaltyRefreshKey={loyaltyRefreshKey}
            loyaltyCustomerId={canUseServer && customer ? customer.id : null}
            loyaltyDiscount={canUseServer ? loyaltyDiscount : 0}
            onLoyaltyValueChange={setLoyaltyDiscount}
            billPromotion={billPromotionPreview}
            onCheckout={handleCheckout}
            loading={loading}
            onAddCustomer={() => setShowCustomerSelect(true)}
            onClearCart={clearCurrentCart}
            focusSearch={focusSearch}
            onScanToSearch={addScannedCode}
            cartSummary={cartSummary}
            checkoutLabel={checkoutLabel}
            queueMode={!shouldUseServerForCheckout}
            sideAction={(
              <>
                <button
                  type="button"
                  onClick={handlePrintBill}
                  disabled={cartItems.length === 0}
                  className="inline-flex h-[50px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Printer size={16} />
                  Bill
                </button>
                {/* Hidden outright when KOT is off, rather than shown disabled beside
                    a line of text explaining why it cannot be pressed. */}
                {kotEnabled ? (
                  <button
                    type="button"
                    onClick={handlePrintKot}
                    disabled={!canUseServer || queueCartActive || printingKot || !hasKotItems || !canPrintKot}
                    className="inline-flex h-[50px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChefHat size={16} />
                    KOT
                  </button>
                ) : null}
              </>
            )}
            footerActions={(
              <>
                {saleMode === SALE_MODES.DINE_IN ? (
                  <button
                    type="button"
                    onClick={() => savePendingDraft()}
                    disabled={savingDraft || !selectedTableId || cartItems.length === 0}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Save size={16} />
                    {savingDraft ? "Saving..." : "Save Draft"}
                  </button>
                ) : null}
                {/* Only speaks when KOT is on and the button is present but unusable.
                    With KOT off there is no button, so there is nothing to explain. */}
                {!kotEnabled ? null
                  : saleMode === SALE_MODES.DINE_IN && !selectedTableId ? (
                  <div className="text-xs text-slate-500">Select a table before saving or sending KOT.</div>
                ) : !canUseServer || queueCartActive ? (
                  <div className="text-xs text-slate-500">KOT printing is available only for server-mode sales.</div>
                ) : !hasKotItems ? (
                  <div className="text-xs text-slate-500">No KOT-enabled items in the cart.</div>
                ) : !canPrintKot ? (
                  <div className="text-xs text-slate-500">KOT already sent for current items. Add new kitchen items to print again.</div>
                ) : null}
              </>
            )}
          />
        </div>
        </ErrorBoundary>
      </div>

      {/* Below lg the cart lives on the selling screen itself: the item grid fills
          everything above this bar and the bar shows the current order over the
          total and checkout. The floating round button it replaces only said how
          many items were waiting; this says what they are. */}
      {canSell && (
        <MobileCartBar
          lines={cartItems.map((item) => ({
            qtyLabel: item.weightItem
              ? `${item.qty} ${item.qtyUnit || item.defaultUnit} ×`
              : `${item.qty}×`,
            name: item.name,
            amount: calculateCartItemTotal(item),
          }))}
          itemCount={cartItems.length}
          total={checkoutTotal}
          checkoutLabel={checkoutLabel}
          queueMode={!shouldUseServerForCheckout}
          loading={loading}
          onCheckout={handleCheckout}
          onOpenCart={() => setShowMobileCart(true)}
        />
      )}

      {showMobileCart && createPortal(
        <div className="fixed inset-0 z-[100] flex h-[100dvh] flex-col bg-slate-100 lg:hidden" role="dialog" aria-modal="true" aria-label="Current order">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
            <button
              type="button"
              onClick={() => setShowMobileCart(false)}
              className="inline-flex h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <ArrowLeft size={20} aria-hidden="true" />
              Back to items
            </button>
            <div className="min-w-0 text-right">
              <p className="truncate text-xs font-medium text-slate-500">{cartSummary}</p>
              <p className="text-sm font-semibold tabular-nums text-slate-900">{cartItems.length} {cartItems.length === 1 ? "item" : "items"}</p>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-hidden bg-white">
          <Cart
            items={cartItems}
            customer={customer}
            setCustomer={setCustomer}
            onUpdateQty={updateQuantity}
            onUpdatePrice={updateUnitPrice}
            onRemoveItem={removeItem}
            onInlineDiscount={handleInlineDiscount}
            onRemovePromotion={removePromotion}
            onRestorePromotion={restorePromotion}
            onUpdateQtyUnit={updateQtyUnit}
            onUpdateWarranty={updateWarranty}
            warrantyOptions={warrantyOptions}
            warrantyEnabled={canAddWarranty}
            billDiscount={billDiscount}
            setBillDiscount={setBillDiscount}
            promotionCode={promotionCode}
            setPromotionCode={setPromotionCode}
            codeStatus={billPromotionPreview?.codeStatus || null}
            loyaltyPoints={loyaltyPoints}
            setLoyaltyPoints={setLoyaltyPoints}
            loyaltyRefreshKey={loyaltyRefreshKey}
            loyaltyCustomerId={canUseServer && customer ? customer.id : null}
            loyaltyDiscount={canUseServer ? loyaltyDiscount : 0}
            onLoyaltyValueChange={setLoyaltyDiscount}
            billPromotion={billPromotionPreview}
            onCheckout={() => {
              setShowMobileCart(false);
              handleCheckout();
            }}
            loading={loading}
            onAddCustomer={() => {
              setShowMobileCart(false);
              setShowCustomerSelect(true);
            }}
            onClearCart={clearCurrentCart}
            focusSearch={focusSearch}
            onScanToSearch={addScannedCode}
            cartSummary={cartSummary}
            checkoutLabel={checkoutLabel}
            queueMode={!shouldUseServerForCheckout}
            sideAction={(
              <>
                <button
                  type="button"
                  onClick={handlePrintBill}
                  disabled={cartItems.length === 0}
                  className="inline-flex h-[50px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Printer size={16} />
                  Bill
                </button>
                {kotEnabled ? (
                  <button
                    type="button"
                    onClick={handlePrintKot}
                    disabled={!canUseServer || queueCartActive || printingKot || !hasKotItems || !canPrintKot}
                    className="inline-flex h-[50px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChefHat size={16} />
                    KOT
                  </button>
                ) : null}
              </>
            )}
            footerActions={
              saleMode === SALE_MODES.DINE_IN ? (
                <button
                  type="button"
                  onClick={() => savePendingDraft()}
                  disabled={savingDraft || !selectedTableId || cartItems.length === 0}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Save size={16} />
                  {savingDraft ? "Saving..." : "Save Draft"}
                </button>
              ) : null
            }
          />
          </div>
        </div>,
        document.body
      )}

      <CustomerSelect isOpen={showCustomerSelect} onClose={() => { setShowCustomerSelect(false); }} onSelectCustomer={setCustomer} />
      <CheckoutOverlay
        isOpen={showPayment}
        onClose={() => { setShowPayment(false); setPaymentError(""); }}
        total={checkoutTotal}
        paidAmount={paidAmount}
        setPaidAmount={setPaidAmount}
        paymentMethod={paymentMethod}
        onSelectPaymentMethod={selectPaymentMethod}
        bankReference={bankReference}
        setBankReference={setBankReference}
        onPlaceOrder={handlePlaceOrder}
        loading={loading}
        printDocumentType={printDocumentType}
        onSelectPrintDocumentType={selectPrintDocumentType}
        isOnline={shouldUseServerForCheckout}
        customer={customer}
        errorMessage={checkoutError}
        paymentMethods={paymentMethods}
      />
      <ConfirmDialog
        isOpen={!!stockOverrideDialog}
        onClose={() => handleStockOverrideDialogClose(false)}
        onConfirm={() => handleStockOverrideDialogClose(true)}
        title="Confirm Stock Override"
        tone="warning"
        message="Stock is insufficient for this sale."
        detail="Continuing will complete the sale and allow negative stock for the shortage items."
        cancelLabel="Go Back"
        confirmLabel="Allow Override"
      >
        {stockOverrideDialog?.shortages?.length ? (
            <div className="overflow-hidden rounded-xl border border-warning-border bg-warning-soft/50">
              <div className="border-b border-warning-border px-4 py-2 text-xs font-bold uppercase text-warning">
                Shortage Items
              </div>
              <div className="divide-y divide-warning-border bg-white">
                {stockOverrideDialog.shortages.map((shortage, index) => (
                  <div key={`${shortage.itemLabel}-${index}`} className="px-4 py-3">
                    <div className="text-sm font-semibold text-slate-800">{shortage.itemLabel}</div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>Need: <span className="font-semibold text-slate-700">{formatStockQuantity(shortage.requiredQuantity)} {shortage.unit}</span></span>
                      <span>Available: <span className="font-semibold text-danger">{formatStockQuantity(shortage.availableQuantity)} {shortage.unit}</span></span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-sm text-warning">
              {stockOverrideDialog?.message}
            </div>
          )}
      </ConfirmDialog>
      <ReceiptPrinter ref={printRef} />
      <InvoicePrinter ref={invoicePrintRef} />
      <KotPrinter ref={kotPrintRef} />
      <BatchSelectModal
        isOpen={showBatchModal}
        onClose={() => {
          setShowBatchModal(false);
          setSelectedBatchItem(null);
        }}
        item={selectedBatchItem}
        onSelectBatch={(batch) => {
          processAddToCart(selectedBatchItem, batch.price ?? selectedBatchItem?.sellingPrice ?? 0, 1, batch);
          setShowBatchModal(false);
          setSelectedBatchItem(null);
        }}
      />
    </div>
  );
};

export default POS;
