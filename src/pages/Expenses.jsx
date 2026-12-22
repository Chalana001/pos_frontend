import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { Ban, Copy, Eye, Plus, Search } from "lucide-react";
import { expensesAPI } from "../api/expenses.api";
import { expenseTypesAPI } from "../api/expenseTypes.api";
import { usersAPI } from "../api/users.api";
import { useAuth } from "../context/AuthContext";
import { useBranch } from "../context/BranchContext";
import { useShift } from "../context/ShiftContext";
import { hasPermission } from "../utils/permissions";
import { formatCurrency, formatDateTime, getLocalDateString } from "../utils/formatters";
import Card from "../components/common/Card";
import Button from "../components/common/Button";
import Modal from "../components/common/Modal";
import Table from "../components/common/Table";
import LoadingSpinner from "../components/common/LoadingSpinner";
import CustomSelect from "../components/common/CustomSelect";
import DatePicker from "../components/common/DatePicker";
import TablePagination from "../components/common/TablePagination";
import FinancialRecordCancelDialog from "../components/common/FinancialRecordCancelDialog";
import FinancialRecordDetailsDialog from "../components/common/FinancialRecordDetailsDialog";
import FinancialRecordRemakeDialog from "../components/common/FinancialRecordRemakeDialog";
import FinancialStatusBadge from "../components/common/FinancialStatusBadge";
import ActionOverflowMenu from "./promotions/components/ActionOverflowMenu";
import useCorrectionModule from "../hooks/useCorrectionModule";
import useSupportWriteAccess from "../hooks/useSupportWriteAccess";
import { correctionErrorMessage, getCorrectionAvailability } from "../utils/financialCorrections";
import { useSearchOnType } from "../hooks/useSearchOnType";

const toLocalDateTimeParam = (date, endOfDay = false) => {
  if (!date) return undefined;
  return `${date}T${endOfDay ? "23:59:59" : "00:00:00"}`;
};

const formatCategoryLabel = (value) => value.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());

const Expenses = () => {
  const { user, isOnline, hasOnlineSession, isOfflineSession } = useAuth();
  const { selectedBranchId } = useBranch();
  const { activeShift, refreshShift } = useShift();
  const currentShift = Array.isArray(activeShift) ? activeShift[0] : activeShift;
  const correctionsModuleEnabled = useCorrectionModule("EXPENSES_CORRECTIONS");
  const { supportWritable, observeSupportResponse } = useSupportWriteAccess();
  const correctionsOnline = isOnline && hasOnlineSession && !isOfflineSession;

  const canViewExpenses = hasPermission(user, "VIEW_EXPENSES");
  const canViewExpenseTypes = hasPermission(user, "VIEW_EXPENSE_TYPES");
  const isCashier = user?.authorization?.roleKey === "CASHIER"
    || (!user?.authorization?.effectivePermissionKeys && user?.role === "CASHIER");
  const canRecordExpenses = hasPermission(user, "RECORD_EXPENSES");
  const canToggleDrawerExpense = canRecordExpenses;
  const canFilterExpensesByUser = hasPermission(user, "VIEW_EXPENSES") && !isCashier;
  const hasActiveShift = currentShift?.status === "OPEN";

  const today = getLocalDateString();

  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [search, setSearch] = useState("");
  const searchRef = useSearchOnType(setSearch);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [cashierId, setCashierId] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [detailsExpense, setDetailsExpense] = useState(null);
  const [cancelExpense, setCancelExpense] = useState(null);
  const [remakeExpense, setRemakeExpense] = useState(null);
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [correctionStatusUnknown, setCorrectionStatusUnknown] = useState(false);
  const correctionSubmitting = useRef(false);
  const expenseListRequest = useRef(0);
  const cashierOptionsRequest = useRef(0);
  const [cashierOptions, setCashierOptions] = useState([{ value: "ALL", label: "All Users" }]);
  const [expenseTypes, setExpenseTypes] = useState([]);
  const [activeExpenseTypes, setActiveExpenseTypes] = useState([]);
  const [page, setPage] = useState(0);
  const [pageInput, setPageInput] = useState("1");
  const [pageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);

  const [formData, setFormData] = useState({
    amount: "",
    expenseTypeId: "",
    description: "",
    isFromDrawer: true,
  });

  const categoryOptions = useMemo(
    () => [
      { value: "ALL", label: "All Expense Types" },
      ...expenseTypes.map((expenseType) => ({
        value: String(expenseType.id),
        label: expenseType.name,
      })),
    ],
    [expenseTypes]
  );

  const modalCategoryOptions = useMemo(
    () => categoryOptions.filter((option) => option.value !== "ALL"),
    [categoryOptions]
  );

  useEffect(() => {
    const requestId = ++expenseListRequest.current;
    const timer = setTimeout(() => {
      fetchExpenses(requestId);
    }, 300);

    return () => {
      clearTimeout(timer);
      expenseListRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewExpenses, selectedBranchId, search, startDate, endDate, categoryFilter, cashierId, statusFilter, page]);

  useEffect(() => {
    setPageInput(String(page + 1));
  }, [page]);

  useEffect(() => {
    if (!canViewExpenseTypes) return;
    const loadExpenseTypes = async () => {
      try {
        const [allResponse, activeResponse] = await Promise.all([
          expenseTypesAPI.list(),
          expenseTypesAPI.listActive(),
        ]);
        const allTypes = Array.isArray(allResponse.data) ? allResponse.data : [];
        const activeTypes = Array.isArray(activeResponse.data) ? activeResponse.data : [];
        setExpenseTypes(allTypes);
        setActiveExpenseTypes(activeTypes);
        setFormData((prev) => {
          const hasSelected = activeTypes.some((type) => String(type.id) === String(prev.expenseTypeId));
          return {
            ...prev,
            expenseTypeId: hasSelected ? prev.expenseTypeId : String(activeTypes[0]?.id || ""),
          };
        });
      } catch (error) {
        console.error("Failed to load expense types", error);
        setExpenseTypes([]);
        setActiveExpenseTypes([]);
      }
    };

    loadExpenseTypes();
  }, [canViewExpenseTypes]);

  useEffect(() => {
    const requestId = ++cashierOptionsRequest.current;
    const loadCashiers = async () => {
      if (!canViewExpenses) return;

      const allOption = { value: "ALL", label: "All Users" };
      try {
        const branchId = selectedBranchId > 0 ? selectedBranchId : user?.branchId;
        const res = await usersAPI.salesFilter(branchId ? { branchId } : {});
        if (requestId !== cashierOptionsRequest.current) return;
        const options = (Array.isArray(res.data) ? res.data : []).map((cashier) => ({
          value: String(cashier.id),
          label: cashier.username || `User ${cashier.id}`,
        }));

        setCashierOptions([allOption, ...options]);
        if (cashierId !== "ALL" && !options.some((option) => option.value === String(cashierId))) {
          setCashierId("ALL");
          setPage(0);
        }
      } catch (error) {
        if (requestId !== cashierOptionsRequest.current) return;
        console.error("Failed to load expense users", error);
        setCashierOptions([allOption]);
      }
    };

    loadCashiers();
    return () => {
      cashierOptionsRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewExpenses, selectedBranchId, user?.branchId]);

  const fetchExpenses = async (requestId = ++expenseListRequest.current) => {
    setLoading(true);
    try {
      const branchId = selectedBranchId || user?.branchId || 0;
      const response = await expensesAPI.getAll({
        branchId: branchId || 0,
        from: toLocalDateTimeParam(startDate),
        to: toLocalDateTimeParam(endDate, true),
        search: search.trim() || undefined,
        expenseTypeId: categoryFilter !== "ALL" ? Number(categoryFilter) : undefined,
        cashierId: cashierId !== "ALL" ? cashierId : undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        page,
        size: pageSize,
      });
      if (requestId !== expenseListRequest.current) return [];
      observeSupportResponse(response);

      const content = response.data?.content || [];
      const responseTotalPages = response.data?.totalPages || 0;
      if (page > 0 && content.length === 0 && page >= responseTotalPages) {
        setPage(Math.max(0, responseTotalPages - 1));
        return [];
      }
      setExpenses(content);
      setTotalPages(responseTotalPages);
      setTotalElements(response.data?.totalElements || content.length);
      return content;
    } catch (err) {
      if (requestId !== expenseListRequest.current) return [];
      toast.error("Failed to fetch expenses");
      setExpenses([]);
      setTotalPages(0);
      setTotalElements(0);
      return [];
    } finally {
      if (requestId === expenseListRequest.current) setLoading(false);
    }
  };

  const resetPage = () => setPage(0);

  const clearFilters = () => {
    setSearch("");
    setStartDate(today);
    setEndDate(today);
    setCategoryFilter("ALL");
    setCashierId("ALL");
    setStatusFilter("ALL");
    setPage(0);
  };

  const goToPage = () => {
    const requestedPage = Number(pageInput);
    if (!Number.isInteger(requestedPage)) {
      setPageInput(String(page + 1));
      return;
    }

    const maxPage = totalPages > 0 ? totalPages : 1;
    setPage(Math.min(Math.max(requestedPage, 1), maxPage) - 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const amount = Number(formData.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Invalid amount");
      return;
    }
    if (!formData.expenseTypeId) {
      toast.error("Expense type is required");
      return;
    }

    const branchId = selectedBranchId || user?.branchId || 0;
    if (!branchId) {
      toast.error("Branch ID is missing");
      return;
    }

    try {
      const payload = {
        amount,
        expenseTypeId: Number(formData.expenseTypeId),
        description: formData.description.trim(),
        branchId,
      };

      payload.isFromDrawer = hasActiveShift ? formData.isFromDrawer : false;

      await expensesAPI.create(payload);

      toast.success("Expense recorded successfully");
      handleCloseModal();
      refreshShift?.();
      fetchExpenses();
    } catch (err) {
      const msg = err.response?.data?.detail || err.response?.data?.message || "Failed to record expense";
      toast.error(msg);
    }
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setFormData({ amount: "", expenseTypeId: String(activeExpenseTypes[0]?.id || ""), description: "", isFromDrawer: true });
  };

  const correctionAvailability = (expense) => getCorrectionAvailability({
    record: expense,
    user,
    kind: "expense",
    moduleEnabled: correctionsModuleEnabled,
    online: correctionsOnline,
    supportWritable,
  });

  const refreshAfterCorrection = async (expense) => {
    if (expense.shiftId != null) {
      try {
        await refreshShift?.();
      } catch (error) {
        console.error("Failed to refresh the shift after expense correction", error);
      }
    }
    await fetchExpenses();
  };

  const refreshExpenseCorrectionStatus = async (original, operation) => {
    if (!original) return false;
    setCorrectionBusy(true);
    try {
      const branchId = selectedBranchId || user?.branchId || 0;
      const response = await expensesAPI.getAll({
        branchId: branchId || 0,
        from: toLocalDateTimeParam(startDate),
        to: toLocalDateTimeParam(endDate, true),
        search: search.trim() || undefined,
        expenseTypeId: categoryFilter !== "ALL" ? Number(categoryFilter) : undefined,
        cashierId: cashierId !== "ALL" ? cashierId : undefined,
        page: 0,
        size: 100,
      });
      observeSupportResponse(response);
      const latest = (response.data?.content || [])
        .find((expense) => String(expense.id) === String(original.id));
      if (!latest) {
        await fetchExpenses();
        toast.error("Could not confirm the latest transaction status. Refresh the list before retrying.");
        return false;
      }

      await fetchExpenses();
      const access = correctionAvailability(latest);
      const canContinue = operation === "remake" ? access.canRemake : access.canCancel;
      if (latest.status !== "ACTIVE" || !canContinue) {
        setCancelExpense(null);
        setRemakeExpense(null);
        setDetailsExpense(latest);
      } else if (operation === "cancel") {
        setCancelExpense(latest);
      } else {
        setRemakeExpense(latest);
      }
      setCorrectionStatusUnknown(false);
      return true;
    } catch (error) {
      console.error("Could not refresh the expense before retry", error);
      return false;
    } finally {
      setCorrectionBusy(false);
    }
  };

  const handleCancelExpense = async (reason) => {
    if (correctionSubmitting.current || !cancelExpense) return;
    correctionSubmitting.current = true;
    setCorrectionBusy(true);
    const original = cancelExpense;
    try {
      await expensesAPI.cancel(original.id, reason);
      toast.success("Expense cancelled successfully");
      setCancelExpense(null);
      setCorrectionStatusUnknown(false);
      await refreshAfterCorrection(original);
    } catch (error) {
      const code = error.response?.data?.code;
      if (code !== "SUPPORT_SESSION_READ_ONLY" && code !== "SUPPORT_SESSION_ENDED" && error.response?.status !== 401) {
        toast.error(correctionErrorMessage(error), error.isBackendConnectionError ? { id: "backend-connection-error" } : undefined);
      }
      if (["ALREADY_CANCELED", "CLOSED_SHIFT", "UNKNOWN_DRAWER_SOURCE", "INCONSISTENT_FINANCIAL_STATE", "CONCURRENT_MODIFICATION"].includes(code)
          || error.isBackendConnectionError || error.response?.status === 0) {
        setCorrectionStatusUnknown(true);
        await refreshExpenseCorrectionStatus(original, "cancel");
      }
    } finally {
      correctionSubmitting.current = false;
      setCorrectionBusy(false);
    }
  };

  const handleRemakeExpense = async (payload) => {
    if (correctionSubmitting.current || !remakeExpense) return;
    correctionSubmitting.current = true;
    setCorrectionBusy(true);
    const original = remakeExpense;
    try {
      const response = await expensesAPI.cancelAndRemake(original.id, payload);
      const replacement = response.data?.replacement;
      toast.success(replacement?.id
        ? `Expense corrected. Replacement #${replacement.id} was recorded.`
        : "Expense corrected successfully");
      setRemakeExpense(null);
      setCorrectionStatusUnknown(false);
      await refreshAfterCorrection(original);
      if (replacement?.createdAt) {
        const replacementDate = getLocalDateString(new Date(replacement.createdAt));
        if ((startDate && replacementDate < startDate) || (endDate && replacementDate > endDate)) {
          toast("The replacement is outside the current date filter.");
        }
      }
    } catch (error) {
      const code = error.response?.data?.code;
      if (code !== "SUPPORT_SESSION_READ_ONLY" && code !== "SUPPORT_SESSION_ENDED" && error.response?.status !== 401) {
        toast.error(correctionErrorMessage(error), error.isBackendConnectionError ? { id: "backend-connection-error" } : undefined);
      }
      if (["ALREADY_CANCELED", "CLOSED_SHIFT", "UNKNOWN_DRAWER_SOURCE", "INCONSISTENT_FINANCIAL_STATE", "CONCURRENT_MODIFICATION"].includes(code)
          || error.isBackendConnectionError || error.response?.status === 0) {
        setCorrectionStatusUnknown(true);
        await refreshExpenseCorrectionStatus(original, "remake");
      }
    } finally {
      correctionSubmitting.current = false;
      setCorrectionBusy(false);
    }
  };

  const correctionExpenseTypes = useMemo(() => {
    const options = activeExpenseTypes.map((expenseType) => ({
      value: String(expenseType.id),
      label: expenseType.name,
      active: true,
    }));
    if (remakeExpense?.expenseTypeId != null
        && !options.some((option) => option.value === String(remakeExpense.expenseTypeId))) {
      options.unshift({
        value: String(remakeExpense.expenseTypeId),
        label: `${remakeExpense.category || "Original category"} (inactive)`,
        active: false,
      });
    }
    return options;
  }, [activeExpenseTypes, remakeExpense]);

  const columns = [
    {
      header: "Date & Time",
      render: (expense) => formatDateTime(expense.createdAt),
    },
    { header: "Branch", accessor: "branchName" },
    {
      header: "Category",
      render: (expense) => (
        <span className="px-2 py-1 bg-slate-100 text-slate-800 rounded-full text-xs font-medium">
          {formatCategoryLabel(expense.category || "")}
        </span>
      ),
    },
    { header: "Description", accessor: "description" },
    {
      header: "Amount",
      className: "text-right tabular-nums",
      render: (expense) => (
        <span className="font-semibold text-slate-900">{formatCurrency(expense.amount)}</span>
      ),
    },
    { header: "Recorded By", accessor: "cashierName" },
    {
      header: "Status",
      render: (expense) => <FinancialStatusBadge status={expense.status} />,
    },
    {
      header: "Shift",
      render: (expense) => (
        <span className="text-slate-500">
          {expense.shiftId ? `#${expense.shiftId}` : "Branch Expense"}
        </span>
      ),
    },
    {
      header: "Actions",
      className: "w-20",
      render: (expense) => {
        const access = correctionAvailability(expense);
        const items = [
          { key: "details", label: "View Details", icon: Eye, onClick: () => setDetailsExpense(expense) },
          access.canCancel && { key: "cancel", label: "Cancel", icon: Ban, danger: true, onClick: () => { setCorrectionStatusUnknown(false); setCancelExpense(expense); } },
          access.canRemake && { key: "remake", label: "Cancel & Remake", icon: Copy, danger: true, onClick: () => { setCorrectionStatusUnknown(false); setRemakeExpense(expense); } },
        ];
        return <ActionOverflowMenu ariaLabel="Expense actions" items={items} />;
      },
    },
  ];

  return (
    <div className="page-enter space-y-6">
      <div className="page-section-enter flex flex-col justify-between gap-4 sm:flex-row sm:items-center" style={{ animationDelay: "40ms" }}>
        <div>
          <h1 className="text-3xl font-bold text-slate-800">Expenses</h1>
          <p className="text-sm text-slate-500 mt-1">Track drawer and branch expenses by date, category, and user.</p>
        </div>

        {canRecordExpenses && <Button
          onClick={() => setShowModal(true)}
          disabled={(isCashier && !hasActiveShift) || activeExpenseTypes.length === 0}
          className={(isCashier && !hasActiveShift) || activeExpenseTypes.length === 0 ? "opacity-50 cursor-not-allowed" : ""}
          title={isCashier && !hasActiveShift ? "You need an open shift to record expenses" : activeExpenseTypes.length === 0 ? "Add at least one active expense type first" : ""}
        >
          <Plus size={20} className="mr-2" />
          Record Expense
        </Button>}
      </div>

      {isCashier && !hasActiveShift && (
        <Card className="ops-alert-card" style={{ animationDelay: "90ms" }}>
          <div className="p-4 bg-warning-soft border border-warning-border rounded-lg">
            <p className="text-sm font-medium text-warning">
              No active shift. Expense history remains available; recording a drawer expense requires an open shift.
            </p>
          </div>
        </Card>
      )}

      {activeExpenseTypes.length === 0 && (
        <Card className="ops-alert-card" style={{ animationDelay: "95ms" }}>
          <div className="p-4 bg-warning-soft border border-warning-border rounded-lg">
            <p className="text-sm font-medium text-warning">
              No active expense types found. Add one from Expense Settings before recording expenses.
            </p>
          </div>
        </Card>
      )}

      <div className="space-y-6">
        <Card className="sales-panel-enter sales-panel-hover overflow-hidden p-0" style={{ animationDelay: "120ms" }}>
          <div className="inventory-filter-bar border-b border-slate-100 bg-slate-50/50 p-4" style={{ animationDelay: "150ms" }}>
            <div className="grid grid-cols-2 gap-3 min-[440px]:grid-cols-3 min-[620px]:grid-cols-4 xl:grid-cols-[minmax(240px,1fr)_150px_150px_180px_170px_160px_auto] xl:items-center">
              <div className="relative col-span-full min-[440px]:col-span-3 min-[620px]:col-span-2 xl:col-span-1 w-full">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-600" size={20} />
                <input aria-label="Search description..."
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    resetPage();
                  }}
                  placeholder="Search description..."
                  ref={searchRef}
                  className="h-[42px] w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-4 text-sm shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="col-span-1">
                <DatePicker
                  value={startDate}
                  onChange={(value) => {
                    setStartDate(value);
                    resetPage();
                  }}
                  buttonClassName="h-[42px] rounded-xl"
                />
              </div>

              <div className="col-span-1">
                <DatePicker
                  value={endDate}
                  onChange={(value) => {
                    setEndDate(value);
                    resetPage();
                  }}
                  buttonClassName="h-[42px] rounded-xl"
                />
              </div>

              <div className="col-span-1">
                <CustomSelect
                  value={categoryFilter}
                  onChange={(value) => {
                    setCategoryFilter(value);
                    resetPage();
                  }}
                  options={categoryOptions}
                  valueKey="value"
                  labelKey="label"
                  placeholder="All Categories"
                  buttonClassName="h-[42px]"
                />
              </div>

              {canFilterExpensesByUser && (
                <div className="col-span-1">
                  <CustomSelect
                    value={cashierId}
                    onChange={(value) => {
                      setCashierId(value);
                      resetPage();
                    }}
                    options={cashierOptions}
                    valueKey="value"
                    labelKey="label"
                    placeholder="All Users"
                    buttonClassName="h-[42px]"
                  />
                </div>
              )}

              <div className="col-span-1">
                <CustomSelect
                  ariaLabel="Filter by status"
                  value={statusFilter}
                  onChange={(value) => {
                    setStatusFilter(value);
                    resetPage();
                  }}
                  options={[
                    { value: "ALL", label: "All Statuses" },
                    { value: "ACTIVE", label: "Active" },
                    { value: "CANCELED", label: "Cancelled" },
                  ]}
                  valueKey="value"
                  labelKey="label"
                  placeholder="All Statuses"
                  buttonClassName="h-[42px]"
                />
              </div>

              <div className="col-span-1">
                <Button type="button" variant="secondary" onClick={clearFilters} disabled={loading} className="h-[42px] w-full px-4 text-sm">
                  Clear
                </Button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="py-12">
              <LoadingSpinner size="lg" text="Loading..." />
            </div>
          ) : (
            <Table columns={columns} data={expenses} />
          )}

          <TablePagination
            summary={`Showing ${expenses.length} of ${totalElements} expenses. Page ${page + 1} of ${totalPages === 0 ? 1 : totalPages}`}
            page={page}
            pageInput={pageInput}
            totalPages={totalPages}
            loading={loading}
            onPageChange={setPage}
            onPageInputChange={setPageInput}
            onGoToPage={goToPage}
          />
        </Card>
      </div>

      {canRecordExpenses && <Modal isOpen={showModal} onClose={handleCloseModal} title="Record Expense">
        <form onSubmit={handleSubmit} className="space-y-4">
          {canToggleDrawerExpense && hasActiveShift && (
            <div className="page-section-enter flex items-center gap-2 rounded-lg border border-slate-200 bg-accent-soft p-3" style={{ animationDelay: "60ms" }}>
              <input
                type="checkbox"
                id="isFromDrawer"
                checked={formData.isFromDrawer}
                onChange={(e) => setFormData({ ...formData, isFromDrawer: e.target.checked })}
                className="w-4 h-4 text-accent rounded focus:ring-accent"
              />
              <label htmlFor="isFromDrawer" className="text-sm font-medium text-slate-900 cursor-pointer">
                Take money from the Cash Drawer (Shift)
              </label>
            </div>
          )}

          <div className="page-section-enter relative z-10" style={{ animationDelay: "100ms" }}>
            <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
            <CustomSelect
              value={formData.expenseTypeId}
              onChange={(value) => setFormData({ ...formData, expenseTypeId: value })}
              options={modalCategoryOptions}
              valueKey="value"
              labelKey="label"
              placeholder="Select Expense Type"
            />
          </div>

          <div className="page-section-enter" style={{ animationDelay: "140ms" }}>
            <label htmlFor="expenses-amount" className="block text-sm font-medium text-slate-700 mb-1">Amount</label>
            <input id="expenses-amount"
              type="text"
              inputMode="decimal"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
              placeholder="0.00"
              value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              required
            />
          </div>

          <div className="page-section-enter" style={{ animationDelay: "180ms" }}>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <textarea
              className="w-full border border-slate-300 rounded-lg px-3 py-2 min-h-[100px] focus:outline-none focus:ring-2 focus:ring-accent"
              placeholder="Enter expense details..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              required
            />
          </div>

          <div className="page-section-enter flex gap-2 pt-4" style={{ animationDelay: "220ms" }}>
            <Button type="submit" className="flex-1">Record Expense</Button>
            <Button type="button" variant="secondary" onClick={handleCloseModal}>Cancel</Button>
          </div>
        </form>
      </Modal>}

      <FinancialRecordDetailsDialog
        isOpen={Boolean(detailsExpense)}
        onClose={() => setDetailsExpense(null)}
        record={detailsExpense}
        kind="expense"
        availabilityReason={detailsExpense ? correctionAvailability(detailsExpense).reason : ""}
        successor={detailsExpense ? expenses.find((row) => String(row.replacesId) === String(detailsExpense.id)) : null}
      />
      <FinancialRecordCancelDialog
        isOpen={Boolean(cancelExpense)}
        onClose={() => { setCancelExpense(null); setCorrectionStatusUnknown(false); }}
        onConfirm={handleCancelExpense}
        onRefreshStatus={() => refreshExpenseCorrectionStatus(cancelExpense, "cancel")}
        record={cancelExpense}
        kind="expense"
        busy={correctionBusy}
        confirmDisabled={correctionStatusUnknown}
        refreshRequired={correctionStatusUnknown}
      />
      <FinancialRecordRemakeDialog
        isOpen={Boolean(remakeExpense)}
        onClose={() => { setRemakeExpense(null); setCorrectionStatusUnknown(false); }}
        onConfirm={handleRemakeExpense}
        onRefreshStatus={() => refreshExpenseCorrectionStatus(remakeExpense, "remake")}
        record={remakeExpense}
        kind="expense"
        expenseTypeOptions={correctionExpenseTypes}
        busy={correctionBusy}
        confirmDisabled={correctionStatusUnknown}
        refreshRequired={correctionStatusUnknown}
      />
    </div>
  );
};

export default Expenses;
