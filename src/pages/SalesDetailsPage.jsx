import React, { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { salesAPI } from "../api/sales.api";
import { returnsAPI } from "../api/returns.api";
import { receiptSettingsAPI } from "../api/receiptSettings.api";
import Card from "../components/common/Card";
import Button from "../components/common/Button";
import CustomSelect from "../components/common/CustomSelect";
import Modal from "../components/common/Modal";
import ReceiptPrinter from "../components/pos/ReceiptPrinter";
import InvoicePrinter from "../components/pos/InvoicePrinter";
import ReturnReceiptPrinter from "../components/pos/ReturnReceiptPrinter";
import { useAuth } from "../context/AuthContext"; 
import { formatQuantityWithUnit } from "../utils/formatters";
import {
  ArrowLeft, Printer, Calendar, User,
  CreditCard, Package, Ban, Wallet, RotateCcw
} from "lucide-react";
import { toast } from "react-hot-toast"; // 🟢 Toast එක Import කළා
import { hasPermission } from "../utils/permissions";
import { hasPlanFeature } from "../utils/subscriptionFeatures";
import { BRAND_NAME_UPPER } from "../utils/branding";
import usePaymentMethods from "../hooks/usePaymentMethods";
import ConfirmDialog from "../components/common/ConfirmDialog";

const getPaymentLabel = (sale) => {
  const paidAmount = Number(sale?.paidAmount || 0);
  const dueAmount = Number(sale?.dueAmount || 0);
  const method = (sale?.paymentMethod || "CASH").replace("_", " ");

  if (paidAmount > 0 && dueAmount > 0) return `${method} + Credit`;
  if (dueAmount > 0) return "Credit";
  return sale?.orderType === "CREDIT" ? "Credit" : method;
};

const SalesDetailsPage = () => {
  const { id } = useParams(); 
  const navigate = useNavigate();
  
  const { user } = useAuth();

  const [sale, setSale] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isCanceling, setIsCanceling] = useState(false);
  const [receiptSettings, setReceiptSettings] = useState(null);
  const [returnSettings, setReturnSettings] = useState(null);

  // 🟢 Modal එකට අදාළ States 
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentBankReference, setPaymentBankReference] = useState("");
  const [paymentLoading, setPaymentLoading] = useState(false);

  const [existingReturns, setExistingReturns] = useState([]);

  // Settlement (credit-collection) methods, backend-driven. Credit itself is
  // excluded server-side: a deferred method cannot settle a balance.
  const { methods: settlementMethods } = usePaymentMethods();
  const paymentMethodOptions = settlementMethods
    .filter((m) => !m.allowsCredit)
    .map((m) => ({ value: m.code, label: m.displayName }));
  const selectedSettlement = settlementMethods.find((m) => m.code === paymentMethod) || null;
  const settlementNeedsReference = selectedSettlement?.referencePolicy === "REQUIRED";
  const settlementReferenceLabel = selectedSettlement?.referenceLabel || "Reference";

  const printRef = useRef(null);
  const invoicePrintRef = useRef(null);
  const returnPrinterRef = useRef(null);

  useEffect(() => {
    loadData();
  }, [id]);

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await salesAPI.getById(id);
      setSale(res.data);

      // Load returns in parallel when the user's grant allows it.
      if (hasPermission(user, "VIEW_RETURNS") || hasPermission(user, "PROCESS_RETURNS")) {
        returnsAPI.listByInvoice(res.data.invoiceNo)
          .then((r) => setExistingReturns(r.data || []))
          .catch(() => setExistingReturns([]));
      } else {
        setExistingReturns([]);
      }

      if (res.data?.branchId) {
        try {
          const settingsRes = await receiptSettingsAPI.getByBranch(res.data.branchId);
          setReceiptSettings(settingsRes.data);
        } catch (settingsError) {
          console.error("Failed to load receipt settings", settingsError);
          setReceiptSettings(null);
        }
        receiptSettingsAPI
          .getByBranch(res.data.branchId, 'RETURN')
          .then((r) => setReturnSettings(r.data))
          .catch(() => setReturnSettings(null));
      } else {
        setReceiptSettings(null);
        setReturnSettings(null);
      }
    } catch (error) {
      console.error("Failed to load Sale details", error);
      toast.error("Failed to load sale details");
    } finally {
      setLoading(false);
    }
  };

  const handlePrintReturnReceipt = (ret) => {
    if (!returnPrinterRef.current || !sale) return;
    const storeName = user?.shopName || BRAND_NAME_UPPER;
    returnPrinterRef.current.printReturn(
      {
        ...ret,
        branchName: sale.branchName,
        branchAddress: sale.branchAddress,
        branchPhone: sale.branchPhone,
        branchLogo: sale.branchLogo,
        // Everything printed from here is a copy: the original left the printer when the
        // return was processed.
        isReprint: true,
      },
      storeName,
      returnSettings || receiptSettings
    );
  };

  // 🖨️ Print Function
  const handlePrint = () => {
    if (!sale || !printRef.current) return;

    const orderData = {
      invoiceNo: sale.invoiceNo,
      subTotal: sale.subTotal,
      billDiscount: sale.billDiscount,
      netTotal: sale.grandTotal, 
      paidAmount: sale.paidAmount,
      dueAmount: sale.dueAmount,
      paymentMethod: sale.paymentMethod,
      orderType: sale.orderType || 'CASH',
      branchName: sale.branchName,
      branchAddress: sale.branchAddress,
      branchPhone: sale.branchPhone,
      branchLogo: sale.branchLogo,
      createdAt: sale.createdAt,
      // Initial-tender facts come from the server, not from a local arithmetic guess,
      // so a reprint matches the original slip after partial payment or settlement.
      changeAmount: sale.changeAmount,
      bankReference: sale.bankReference,
      // What this sale did to the customer's points, as it stood then. A reprint has to
      // match the slip it copies, so the balance comes from the order, not the account.
      loyaltyPointsEarned: sale.loyaltyPointsEarned,
      loyaltyPointsRedeemed: sale.loyaltyPointsRedeemed,
      loyaltyDiscountAmount: sale.loyaltyDiscountAmount,
      loyaltyPointsBalance: sale.loyaltyPointsBalance,
      // Sales history only ever reprints. The customer's own slip came off the till at
      // checkout, so this one has to be marked as the copy it is.
      isReprint: true,
      promotionDiscountTotal: sale.promotionDiscountTotal,
      billPromotionDiscountAmount: sale.billPromotionDiscountAmount,
    };

    const cartItems = sale.items.map(item => ({
      name: item.itemName,
      altName: item.altName || null,
      unitPrice: item.unitPrice,
      qty: item.qty,
      qtyUnit: item.qtyUnit,
      discountType: item.discountType || 'FIXED',
      discountValue: item.discountValue || 0,
      lineTotal: item.lineTotal,
      finalUnitPrice: item.finalUnitPrice,
      // The offer's own share of the line's cut, and its name, so a reprint labels the
      // discount row exactly as the slip printed at the till did.
      promotionDiscountAmount: Number(item.promotionDiscountAmount || 0),
      promotionName: item.promotionName || null,
      warrantyLabel: item.warrantyLabel,
      warrantyPeriodValue: item.warrantyPeriodValue,
      warrantyPeriodUnit: item.warrantyPeriodUnit,
    }));

    const storeName = user?.shopName || BRAND_NAME_UPPER; 
    
    const shiftData = {
      cashierName: sale.cashierName || (sale.cashierUserId ? `Cashier #${sale.cashierUserId}` : "Cashier")
    };

    const customerData = sale.customerId ? { name: sale.customerName } : null;

    printRef.current.printOrder(orderData, cartItems, storeName, shiftData, customerData, receiptSettings);
  };

  const handlePrintFullInvoice = () => {
    if (!sale || !invoicePrintRef.current) return;

    const orderData = {
      invoiceNo: sale.invoiceNo,
      subTotal: sale.subTotal,
      billDiscount: sale.billDiscount,
      netTotal: sale.grandTotal,
      paidAmount: sale.paidAmount,
      dueAmount: sale.dueAmount,
      paymentMethod: sale.paymentMethod,
      orderType: sale.orderType || 'CASH',
      branchName: sale.branchName,
      branchAddress: sale.branchAddress,
      branchPhone: sale.branchPhone,
      branchLogo: sale.branchLogo,
      bankReference: sale.bankReference,
      createdAt: sale.createdAt,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      cashierName: sale.cashierName,
      note: sale.note || "",
      loyaltyDiscountAmount: sale.loyaltyDiscountAmount,
      promotionDiscountTotal: sale.promotionDiscountTotal,
      billPromotionDiscountAmount: sale.billPromotionDiscountAmount,
    };

    const cartItems = sale.items.map((item) => ({
      name: item.itemName,
      altName: item.altName || null,
      barcode: item.barcode,
      unitPrice: item.unitPrice,
      qty: item.qty,
      qtyUnit: item.qtyUnit,
      discountType: item.discountType || 'FIXED',
      discountValue: item.discountValue || 0,
      lineTotal: item.lineTotal,
      finalUnitPrice: item.finalUnitPrice,
      // The offer's own share of the line's cut, and its name, so a reprint labels the
      // discount row exactly as the slip printed at the till did.
      promotionDiscountAmount: Number(item.promotionDiscountAmount || 0),
      promotionName: item.promotionName || null,
      warrantyLabel: item.warrantyLabel,
      warrantyPeriodValue: item.warrantyPeriodValue,
      warrantyPeriodUnit: item.warrantyPeriodUnit,
    }));

    const storeName = user?.shopName || BRAND_NAME_UPPER;
    const shiftData = {
      branchName: sale.branchName,
      branchAddress: sale.branchAddress,
      branchPhone: sale.branchPhone,
      branchLogo: sale.branchLogo,
      cashierName: sale.cashierName || (sale.cashierUserId ? `Cashier #${sale.cashierUserId}` : "Cashier"),
    };
    const customerData = sale.customerId
      ? { name: sale.customerName, phone: sale.customerPhone, address: sale.customerAddress }
      : null;

    invoicePrintRef.current.printInvoice(orderData, cartItems, storeName, shiftData, customerData, receiptSettings);
  };

  const handleOpenPayment = () => {
    setPaymentAmount(String(Math.max(0, Number(sale?.dueAmount || 0))));
    setPaymentMethod("CASH");
    setPaymentNote("");
    setPaymentBankReference("");
    setShowPaymentModal(true);
  };

  const executeSalePayment = async () => {
    const amount = Number(paymentAmount || 0);
    const saleDue = Number(sale?.dueAmount || 0);

    if (!amount || amount <= 0) {
      toast.error("Payment amount is required");
      return;
    }
    if (amount > saleDue) {
      toast.error("Payment amount cannot exceed this sale due amount");
      return;
    }
    if (settlementNeedsReference && !paymentBankReference.trim()) {
      toast.error(`${settlementReferenceLabel} is required for ${selectedSettlement.displayName} payments`);
      return;
    }

    try {
      setPaymentLoading(true);
      await salesAPI.recordPayment(sale.invoiceNo, {
        amount,
        paymentMethod,
        bankReference: selectedSettlement?.referencePolicy !== "NONE" ? paymentBankReference.trim() : undefined,
        note: paymentNote || `Payment for sale ${sale.invoiceNo}`,
      });
      toast.success("Sale payment recorded");
      setShowPaymentModal(false);
      await loadData();
    } catch (error) {
      console.error("Failed to record sale payment", error);
      toast.error(error.response?.data?.message || "Failed to record sale payment");
    } finally {
      setPaymentLoading(false);
    }

  };

  // 🟢 1. Open Modal
  const handleCancelClick = () => { 
    setShowCancelModal(true);
  };

  // 🟢 2. Execute Cancel (Modal එකෙන් Confirm කරාම)
  const executeCancelSale = async (reason) => {
    if (!reason?.trim()) {
      toast.error("Cancel reason is required!");
      return; 
    }

    try {
      setIsCanceling(true);
      await salesAPI.cancel(sale.invoiceNo, { reason });
      
      toast.success("Order canceled successfully! Stock has been reversed.");
      setShowCancelModal(false); // Modal එක වහනවා
      loadData(); // Data අලුත් කරනවා
    } catch (error) {
      console.error("Failed to cancel order", error);
      toast.error(error.response?.data?.message || "Failed to cancel the order.");
    } finally {
      setIsCanceling(false);
    }
  };

  if (loading) return <div className="p-10 text-center text-slate-500">Loading details...</div>;
  if (!sale) return <div className="p-10 text-center text-danger">Sale record not found!</div>;

  const isCanceled = sale.status === 'CANCELED';
  const canCancelOrder =
    hasPermission(user, "CANCEL_ORDERS") &&
    hasPlanFeature(user?.planName, "ORDER_CANCEL");
  const canProcessReturn =
    !isCanceled &&
    hasPermission(user, "PROCESS_RETURNS") &&
    hasPlanFeature(user?.planName, "ORDER_RETURNS");
  const saleDue = Number(sale.dueAmount || 0);
  const canPaySale = !isCanceled && sale.customerId && saleDue > 0
    && hasPermission(user, "RECORD_SALE_PAYMENTS");

  // The money on this sale, laid out the way the cart showed it at the till: shelf total,
  // then what each kind of cut took off, then what was owed. Every figure comes from the
  // order as stored. A line's cut is its shelf total less what it came to; the offer's
  // share is the amount the engine recorded, and the cashier's share is the remainder,
  // since the stored discount pair folds both into one per-unit number.
  const money = (value) => Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lineShelfTotal = (item) => {
    const qty = Number(item?.qty || 0);
    const unit = String(item?.qtyUnit || "").toUpperCase();
    const primaryQty = unit === "G" || unit === "ML" ? qty / 1000 : qty;
    return primaryQty * Number(item?.unitPrice || 0);
  };
  const lineCut = (item) => Math.max(0, lineShelfTotal(item) - Number(item?.lineTotal || 0));
  const lineOfferCut = (item) => Math.min(Math.max(0, Number(item?.promotionDiscountAmount || 0)), lineCut(item));
  const lineManualCut = (item) => Math.max(0, lineCut(item) - lineOfferCut(item));
  const saleItems = Array.isArray(sale.items) ? sale.items : [];
  const shelfTotal = saleItems.reduce((sum, item) => sum + lineShelfTotal(item), 0);
  const itemOffers = saleItems.reduce((sum, item) => sum + lineOfferCut(item), 0);
  const itemDiscounts = saleItems.reduce((sum, item) => sum + lineManualCut(item), 0);
  const billDiscountAmount = Number(sale.billDiscount || 0);
  const billOfferName = sale.billPromotionId ? sale.billPromotionName : null;
  const pointsDiscount = Number(sale.loyaltyDiscountAmount || 0);
  const pointsRedeemed = Number(sale.loyaltyPointsRedeemed || 0);

  return (
    <div className="page-enter space-y-6 pb-20">
      
      {/* 🖨️ Hidden Printer Components */}
      <ReceiptPrinter ref={printRef} />
      <InvoicePrinter ref={invoicePrintRef} />
      <ReturnReceiptPrinter ref={returnPrinterRef} />

      {/* --- TOP BAR --- */}
      <div className="page-section-enter print:hidden flex items-center justify-between" style={{ animationDelay: "80ms" }}>
        <Button variant="secondary" onClick={() => navigate("/sales")}>
          <ArrowLeft size={18} className="mr-2" /> Back to History
        </Button>
        
        <div className="flex gap-3 flex-wrap">
            {/* Process Return button */}
            {canProcessReturn && (
                <Button
                    className="bg-warning-soft text-warning hover:bg-warning-soft border border-warning-border shadow-sm"
                    onClick={() => navigate(`/sales/${sale.invoiceNo}/return`)}
                >
                    <RotateCcw size={18} className="mr-2 text-warning" />
                    Process Return
                    {existingReturns.length > 0 && (
                        <span className="ml-2 bg-accent text-white text-xs rounded-full px-1.5 py-0.5 font-bold">
                            {existingReturns.length}
                        </span>
                    )}
                </Button>
            )}
            {canPaySale && (
                <Button
                    className="bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 shadow-sm"
                    onClick={handleOpenPayment}
                >
                    <Wallet size={18} className="mr-2 text-slate-500" />
                    Pay Due
                </Button>
            )}
            {/* 🟢 Cancel Button (Updated Design) */}
            {!isCanceled && canCancelOrder && (
                <Button 
                    className="bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 shadow-sm" 
                    onClick={handleCancelClick}
                    disabled={isCanceling}
                >
                    <Ban size={18} className="mr-2 text-slate-500" /> 
                    {isCanceling ? "Canceling..." : "Cancel Order"}
                </Button>
            )}

            <Button 
                className="bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-50 shadow-sm" 
                onClick={handlePrint} 
                disabled={isCanceled} 
            >
                <Printer size={18} className="mr-2" /> Print Receipt
            </Button>
            <Button
                className="bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 shadow-sm"
                onClick={handlePrintFullInvoice}
                disabled={isCanceled}
            >
                <Printer size={18} className="mr-2" /> Full Invoice PDF
            </Button>
        </div>
      </div>

      {/* --- MAIN INVOICE HEADER --- */}
      <Card className={`sales-panel-enter sales-panel-hover p-6 border-t-4 shadow-md transition-all ${isCanceled ? 'border-t-slate-400 bg-slate-50' : 'border-t-success-border'}`} style={{ animationDelay: "130ms" }}>
        <div className="flex flex-col md:flex-row justify-between gap-6">
          
          {/* Left: Invoice Info */}
          <div>
            <div className="flex items-center gap-3 mb-1">
                <h1 className={`text-2xl font-bold ${isCanceled ? 'text-slate-500 line-through opacity-70' : 'text-slate-800'}`}>
                    {sale.invoiceNo}
                </h1>
                
                {/* 🏷️ Status Badge */}
                {isCanceled ? (
                    <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-200 text-slate-700 border border-slate-300">
                        CANCELED
                    </span>
                ) : (
                    <span className="px-2 py-0.5 rounded text-xs font-bold bg-success-soft text-success border border-success-border">
                        {getPaymentLabel(sale)}
                    </span>
                )}
            </div>
            
            <div className="text-sm text-slate-500 flex items-center gap-2">
              <Calendar size={14} />
              {new Date(sale.createdAt).toLocaleString()}
            </div>
            
            <div className="mt-3 text-xs text-slate-500 font-mono flex items-center gap-2">
               <CreditCard size={14}/> 
               Payment: <span className="font-semibold text-slate-700">{getPaymentLabel(sale)}</span>
            </div>

            <div className="mt-2 text-xs text-slate-500 font-mono flex items-center gap-2">
               <User size={14}/>
               Sold By: <span className="font-semibold text-slate-700">{sale.cashierName || "Unknown"}</span>
            </div>
            
            {/* 🔴 Cancel Reason display update */}
            {isCanceled && sale.cancelReason && (
                <div className="mt-4 text-sm text-slate-700 bg-slate-100 p-3 rounded-lg border border-slate-200 inline-block">
                    <b>Cancel Reason:</b> {sale.cancelReason}
                </div>
            )}
          </div>

          {/* Right: Customer & Total */}
          <div className="text-right">
            <h3 className="text-sm font-semibold text-slate-600 uppercase mb-1">Customer</h3>
            <div className="flex items-center justify-end gap-2 mb-3">
                <div className={`font-bold text-lg ${isCanceled ? 'text-slate-500' : 'text-slate-700'}`}>
                    {sale.customerName || "Walk-in Customer"}
                </div>
                <div className="bg-slate-100 p-1.5 rounded-full text-accent">
                    <User size={18} />
                </div>
            </div>
            
            <div className={`p-3 rounded-lg inline-block min-w-[260px] text-left ${isCanceled ? 'bg-slate-100 opacity-80' : 'bg-slate-100'}`}>
                {/* Shelf total down to what was owed, one row per kind of cut, each shown
                    only when it took something off. The same rows the cart showed. */}
                <div className="space-y-1 text-sm">
                    <div className="flex justify-between gap-8">
                        <span className="text-slate-500">Sub Total</span>
                        <span className="font-semibold text-slate-700">{money(shelfTotal)} LKR</span>
                    </div>
                    {itemDiscounts > 0.004 ? (
                        <div className="flex justify-between gap-8">
                            <span className="text-slate-500">Item Discounts</span>
                            <span className="font-semibold text-warning">-{money(itemDiscounts)} LKR</span>
                        </div>
                    ) : null}
                    {itemOffers > 0.004 ? (
                        <div className="flex justify-between gap-8">
                            <span className="text-slate-500">Item Offers</span>
                            <span className="font-semibold text-success">-{money(itemOffers)} LKR</span>
                        </div>
                    ) : null}
                    {billDiscountAmount > 0.004 ? (
                        <div className="flex justify-between gap-8">
                            <span className="min-w-0 truncate text-slate-500" title={billOfferName || undefined}>
                                {billOfferName ? `Bill Offer (${billOfferName})` : "Bill Discount"}
                            </span>
                            <span className={`shrink-0 font-semibold ${billOfferName ? 'text-success' : 'text-warning'}`}>-{money(billDiscountAmount)} LKR</span>
                        </div>
                    ) : null}
                    {pointsDiscount > 0.004 ? (
                        <div className="flex justify-between gap-8">
                            <span className="text-slate-500">Points Used{pointsRedeemed > 0 ? ` (${pointsRedeemed.toLocaleString()})` : ""}</span>
                            <span className="font-semibold text-accent">-{money(pointsDiscount)} LKR</span>
                        </div>
                    ) : null}
                </div>
                <div className="mt-3 border-t border-slate-200 pt-3">
                    <div className="text-xs text-slate-500 uppercase font-bold">Grand Total</div>
                    <div className={`text-2xl font-bold ${isCanceled ? 'text-slate-500 line-through' : 'text-success'}`}>
                        {sale.grandTotal?.toLocaleString(undefined, {minimumFractionDigits: 2})} <span className="text-sm text-slate-500">LKR</span>
                    </div>
                </div>
                <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
                    <div className="flex justify-between gap-8">
                        <span className="text-slate-500">Paid</span>
                        <span className="font-semibold text-success">
                            {(sale.paidAmount || 0).toLocaleString(undefined, {minimumFractionDigits: 2})} LKR
                        </span>
                    </div>
                    <div className="flex justify-between gap-8">
                        <span className="text-slate-500">Due</span>
                        <span className={`font-semibold ${(sale.dueAmount || 0) > 0 ? 'text-danger' : 'text-slate-500'}`}>
                            {(sale.dueAmount || 0).toLocaleString(undefined, {minimumFractionDigits: 2})} LKR
                        </span>
                    </div>
                </div>
            </div>
          </div>

        </div>
      </Card>

      {/* --- SEPARATOR --- */}
      <div className="page-section-enter flex items-center gap-4 py-2 opacity-70" style={{ animationDelay: "180ms" }}>
        <div className="h-px bg-slate-300 flex-1"></div>
        <span className="text-slate-600 text-sm font-semibold uppercase">Purchased Items</span>
        <div className="h-px bg-slate-300 flex-1"></div>
      </div>

      {/* --- ITEMS TABLE --- */}
      <Card className={`sales-panel-enter p-0 overflow-hidden shadow-sm ${isCanceled ? 'opacity-70 grayscale-[30%]' : ''}`} style={{ animationDelay: "220ms" }}>
        {!sale.items || sale.items.length === 0 ? (
            <div className="p-8 text-center text-slate-600">
                <Package size={32} className="mx-auto mb-2 opacity-50"/>
                No items found for this invoice.
            </div>
        ) : (
            <div className="app-table-wrap">
                <table className="app-table">
                    <thead className="app-table-head">
                        <tr>
                            <th className="p-4 w-10">#</th>
                            <th className="p-4">Item Name</th>
                            <th className="p-4">Barcode</th>
                            <th className="p-4 text-right">Unit Price</th>
                            <th className="p-4 text-center">Qty</th>
                            <th className="p-4 text-right">Discount</th>
                            <th className="p-4">Warranty</th>
                            <th className="p-4 text-right pr-6">Line Total</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {sale.items.map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-4 text-slate-600">{idx + 1}</td>
                                <td className="p-4"><span className="font-medium text-slate-700">{item.itemName}</span>{item.altName && <span className="block text-xs text-slate-600">{item.altName}</span>}</td>
                                <td className="p-4 text-slate-500 font-mono text-xs">{item.barcode}</td>
                                <td className="p-4 text-right text-slate-600">
                                    {item.unitPrice?.toLocaleString(undefined, {minimumFractionDigits: 2})}
                                </td>
                                <td className="p-4 text-center">
                                    <span className="bg-slate-100 border px-2 py-1 rounded font-bold text-slate-700">
                                        {formatQuantityWithUnit(item.qty, item.qtyUnit)}
                                    </span>
                                </td>
                                {/* What this line lost, not the stored per-unit pair: that pair
                                    reads "-30" on a 5 kg line that lost 150. Offer and cashier's
                                    cut are named separately underneath. */}
                                <td className="p-4 text-right text-xs">
                                    {lineCut(item) > 0.004 ? (
                                        <div className="space-y-0.5">
                                            <div className="font-semibold text-danger">- {money(lineCut(item))}</div>
                                            {lineOfferCut(item) > 0.004 ? (
                                                <div className="text-success" title={item.promotionName || undefined}>
                                                    {item.promotionName || "Offer"}: -{money(lineOfferCut(item))}
                                                </div>
                                            ) : null}
                                            {lineOfferCut(item) > 0.004 && lineManualCut(item) > 0.004 ? (
                                                <div className="text-warning">Discount: -{money(lineManualCut(item))}</div>
                                            ) : null}
                                            {item.finalUnitPrice != null && lineCut(item) > 0.004 ? (
                                                <div className="text-slate-500">@ {money(item.finalUnitPrice)}</div>
                                            ) : null}
                                        </div>
                                    ) : '-'}
                                </td>
                                <td className="p-4 text-slate-600">
                                    {item.warrantyLabel || "-"}
                                </td>
                                <td className="p-4 text-right font-bold text-slate-800 pr-6">
                                    {item.lineTotal?.toLocaleString(undefined, {minimumFractionDigits: 2})}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        )}
      </Card>

      {/* ── Returns History Section ── */}
      {existingReturns.length > 0 && (
        <>
          <div className="page-section-enter flex items-center gap-4 py-2 opacity-70" style={{ animationDelay: "260ms" }}>
            <div className="h-px bg-slate-300 flex-1"></div>
            <span className="text-slate-600 text-sm font-semibold uppercase">Return History</span>
            <div className="h-px bg-slate-300 flex-1"></div>
          </div>

          <div className="space-y-3" style={{ animationDelay: "300ms" }}>
            {existingReturns.map((ret) => (
              <div
                key={ret.id}
                className="rounded-2xl border border-warning-border bg-warning-soft p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <RotateCcw size={14} className="text-warning" />
                    <span className="font-mono font-bold text-warning text-sm">{ret.returnNo}</span>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-warning-soft text-warning">
                      {ret.refundMethod}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(ret.createdAt).toLocaleString()}, {ret.items?.length || 0} item(s), {ret.reason}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-xs text-slate-600 uppercase font-semibold">Refunded</div>
                    <div className="font-bold text-danger text-base">
                      -{Number(ret.totalRefundAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })} LKR
                    </div>
                  </div>
                  <Button
                    className="bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs shadow-sm"
                    onClick={() => handlePrintReturnReceipt(ret)}
                  >
                    <Printer size={14} className="mr-1" /> Reprint
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Modal isOpen={showPaymentModal} onClose={() => setShowPaymentModal(false)} title="Sale Due Payment" size="sm">
            <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Invoice Due</span>
                <span className="font-bold text-danger">
                  {saleDue.toLocaleString(undefined, { minimumFractionDigits: 2 })} LKR
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-500">Customer</span>
                <span className="font-semibold text-slate-700">{sale.customerName}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-500">Invoice</span>
                <span className="font-semibold text-slate-700">{sale.invoiceNo}</span>
              </div>
            </div>

            <label htmlFor="salesdetailspage-amount" className="mb-1 block text-xs font-semibold uppercase text-slate-600">Amount</label>
            <input id="salesdetailspage-amount"
              type="number"
              min="0"
              max={saleDue}
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="mb-4 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-right text-sm outline-none transition focus:ring-2 focus:ring-accent"
              autoFocus
            />

            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Method</label>
            <CustomSelect
              value={paymentMethod}
              onChange={setPaymentMethod}
              options={paymentMethodOptions}
              className="mb-4"
              buttonClassName="py-2 focus:ring-accent"
            />
            {selectedSettlement?.referencePolicy !== "NONE" && (
              <>
                <label htmlFor="salesdetailspage-bank-reference" className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  {settlementReferenceLabel}
                </label>
                <input
                  id="salesdetailspage-bank-reference"
                  type="text"
                  value={paymentBankReference}
                  onChange={(e) => setPaymentBankReference(e.target.value)}
                  className="mb-4 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-accent"
                  placeholder="Transaction reference"
                  maxLength={120}
                  autoFocus
                />
              </>
            )}

            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Note</label>
            <textarea
              rows="2"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              className="mb-6 w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-accent"
              placeholder="Optional note"
            />

            <div className="flex justify-end gap-3">
              <Button
                variant="secondary"
                onClick={() => setShowPaymentModal(false)}
                disabled={paymentLoading}
              >
                Cancel
              </Button>
              <Button
                className="bg-accent text-white hover:bg-accent"
                onClick={executeSalePayment}
                disabled={paymentLoading}
              >
                {paymentLoading ? "Processing..." : "Confirm Payment"}
              </Button>
            </div>
      </Modal>
      
      <ConfirmDialog
            isOpen={showCancelModal}
            onClose={() => setShowCancelModal(false)}
            onConfirm={executeCancelSale}
            title="Cancel Order"
            message="Are you sure you want to cancel this order?"
            detail="This action will reverse the stock. Please provide a reason below."
            input={{ multiline: true, placeholder: "Type cancellation reason here..." }}
            busy={isCanceling}
            cancelLabel="Go Back"
            confirmLabel={isCanceling ? "Canceling..." : "Cancel Order"}
          />

    </div>
  );
};

export default SalesDetailsPage;
