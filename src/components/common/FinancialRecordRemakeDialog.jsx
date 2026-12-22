import React, { useEffect, useState } from 'react';
import Button from './Button';
import CustomSelect from './CustomSelect';
import Input from './Input';
import Modal from './Modal';
import { formatCurrency } from '../../utils/formatters';
import { formatShiftStatus } from '../../utils/financialCorrections';

const makeInitialForm = (record) => ({
  reason: '',
  amount: String(record?.amount ?? ''),
  expenseTypeId: record?.expenseTypeId == null ? '' : String(record.expenseTypeId),
  description: record?.description ?? '',
  fromDrawer: record?.drawerSource === 'DRAWER',
  replacementReason: record?.reason ?? '',
  bankAccountId: record?.bankAccountId == null ? '' : String(record.bankAccountId),
});

const FinancialRecordRemakeDialog = ({
  isOpen,
  onClose,
  onConfirm,
  record,
  kind,
  expenseTypeOptions = [],
  bankAccountOptions = [],
  busy = false,
  confirmDisabled = false,
  refreshRequired = false,
  onRefreshStatus,
}) => {
  const [form, setForm] = useState(() => makeInitialForm(record));
  const isExpense = kind === 'expense';
  const recordId = record?.id;
  const originalAmount = record?.amount;
  const expenseTypeId = record?.expenseTypeId;
  const originalDescription = record?.description;
  const drawerSource = record?.drawerSource;
  const originalReason = record?.reason;
  const originalBankAccountId = record?.bankAccountId;

  useEffect(() => {
    if (isOpen && recordId != null) {
      setForm(makeInitialForm({
        amount: originalAmount,
        expenseTypeId,
        description: originalDescription,
        drawerSource,
        reason: originalReason,
        bankAccountId: originalBankAccountId,
      }));
    }
  }, [isOpen, recordId, originalAmount, expenseTypeId, originalDescription, drawerSource, originalReason, originalBankAccountId]);

  if (!record) return null;

  const amount = Number(form.amount);
  const selectedType = expenseTypeOptions.find((option) => String(option.value) === String(form.expenseTypeId));
  const selectedBank = bankAccountOptions.find((option) => String(option.value) === String(form.bankAccountId));
  const reasonValid = form.reason.trim().length > 0 && form.reason.trim().length <= 255;
  const replacementText = isExpense ? form.description.trim() : form.replacementReason.trim();
  const replacementTextValid = replacementText.length > 0 && replacementText.length <= 255;
  const amountValid = Number.isFinite(amount) && amount >= 1;
  const typeValid = !isExpense || (selectedType && selectedType.active !== false);
  const bankValid = isExpense || !form.bankAccountId || (selectedBank && selectedBank.active !== false);
  const canSubmit = reasonValid && replacementTextValid && amountValid && typeValid && bankValid
    && !busy && !confirmDisabled && !refreshRequired;
  const classificationMessage = isExpense
    ? (record.drawerSource === 'DRAWER' || form.fromDrawer
      ? 'This correction is drawer-related. The backend applies the financial reversal atomically.'
      : 'This correction is record-only and does not change a drawer total.')
    : (record.shiftId == null
      ? 'This replacement remains outside-shift and record-only.'
      : `This replacement stays on the original shift #${record.shiftId}.`);

  const submit = (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      reason: form.reason.trim(),
      replacement: isExpense
        ? {
            amount,
            expenseTypeId: Number(form.expenseTypeId),
            description: form.description.trim(),
            fromDrawer: record.shiftId == null ? false : form.fromDrawer,
          }
        : {
            amount,
            reason: form.replacementReason.trim(),
            bankAccountId: form.bankAccountId ? Number(form.bankAccountId) : null,
          },
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={busy ? undefined : onClose}
      title={isExpense ? 'Cancel & Remake Expense' : 'Cancel & Remake Cash Drop'}
      size="lg"
    >
      <form
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.target?.tagName !== 'TEXTAREA'
              && event.target?.getAttribute('role') !== 'combobox' && event.target?.type !== 'submit') {
            event.preventDefault();
          }
        }}
        className="space-y-5"
      >
        <section className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2" aria-label="Original transaction">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Original transaction</p>
            <p className="mt-1 text-sm font-semibold text-slate-800">#{record.id} · {formatCurrency(record.amount)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recorded by</p>
            <p className="mt-1 text-sm text-slate-800">{record.cashierName || '—'}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Original branch</p>
            <p className="mt-1 text-sm text-slate-800">{record.branchName || (record.branchId ? `#${record.branchId}` : '—')}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Original shift</p>
            <p className="mt-1 text-sm text-slate-800">
              {record.shiftId == null
                ? (isExpense ? 'No shift · record only' : 'Outside shift / record only')
                : `#${record.shiftId} · ${formatShiftStatus(record.originalShiftStatus)}`}
            </p>
          </div>
        </section>

        <div className="rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning" role="status">
          {classificationMessage} The original and replacement are saved in one server transaction; this is not a separate cancel and create.
        </div>
        {refreshRequired && (
          <div className="rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning" role="alert">
            <p>Could not confirm the latest transaction status. Refresh it before retrying.</p>
            <Button type="button" variant="secondary" className="mt-3" onClick={onRefreshStatus} disabled={busy}>
              Refresh transaction status
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Original amount"
            value={formatCurrency(record.amount)}
            readOnly
            className="tabular-nums"
          />
          <Input
            label="Replacement amount"
            value={form.amount}
            onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))}
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            required
          />
        </div>

        {isExpense ? (
          <>
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="expense-remake-type">Replacement category</label>
              <CustomSelect
                id="expense-remake-type"
                ariaLabel="Replacement category"
                value={form.expenseTypeId}
                onChange={(value) => setForm((current) => ({ ...current, expenseTypeId: value }))}
                options={expenseTypeOptions}
                valueKey="value"
                labelKey="label"
                placeholder="Select an active expense type"
              />
              {selectedType?.active === false && (
                <p className="mt-1 text-sm text-warning">The original category is inactive. Choose an active category to continue.</p>
              )}
            </div>
            <Input
              label="Replacement description"
              value={form.description}
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
              maxLength={255}
              required
            />
            {record.shiftId != null ? (
              <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={form.fromDrawer}
                  onChange={(event) => setForm((current) => ({ ...current, fromDrawer: event.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-accent focus:ring-accent"
                />
                Replacement uses the original shift drawer
              </label>
            ) : (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">A no-shift expense remains non-drawer.</p>
            )}
          </>
        ) : (
          <>
            <Input
              label="Replacement cash-drop reason"
              value={form.replacementReason}
              onChange={(event) => setForm((current) => ({ ...current, replacementReason: event.target.value }))}
              maxLength={255}
              required
            />
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700" htmlFor="cash-drop-remake-bank">Replacement bank account</label>
              <CustomSelect
                id="cash-drop-remake-bank"
                ariaLabel="Replacement bank account"
                value={form.bankAccountId}
                onChange={(value) => setForm((current) => ({ ...current, bankAccountId: value }))}
                options={bankAccountOptions}
                valueKey="value"
                labelKey="label"
                placeholder="Cash / Safe (not banked yet)"
              />
              {selectedBank?.active === false && (
                <p className="mt-1 text-sm text-warning">The original bank account is inactive. Choose an active account or Cash / Safe.</p>
              )}
            </div>
          </>
        )}

        <div>
          <Input
            label="Correction reason"
            value={form.reason}
            onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
            maxLength={255}
            required
          />
          <p className="mt-1 text-right text-xs text-slate-500">{form.reason.length}/255</p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy} className="w-full sm:w-auto">Back</Button>
          <Button type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
            {busy ? 'Saving…' : 'Confirm Cancel & Remake'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default FinancialRecordRemakeDialog;
