import React from 'react';
import ConfirmDialog from './ConfirmDialog';
import Button from './Button';
import { formatCurrency } from '../../utils/formatters';
import { formatDrawerSource, formatShiftStatus } from '../../utils/financialCorrections';

const FinancialRecordCancelDialog = ({
  isOpen,
  onClose,
  onConfirm,
  record,
  kind,
  busy,
  confirmDisabled = false,
  refreshRequired = false,
  onRefreshStatus,
}) => {
  if (!record) return null;
  const isExpense = kind === 'expense';

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={busy ? undefined : onClose}
      onConfirm={onConfirm}
      title={isExpense ? 'Cancel Expense' : 'Cancel Cash Drop'}
      message={`${isExpense ? 'Expense' : 'Cash drop'} #${record.id} · ${formatCurrency(record.amount)}`}
      detail="This transaction will be cancelled permanently. This action cannot be undone."
      tone="danger"
      confirmLabel="Confirm Cancellation"
      busy={busy}
      confirmDisabled={confirmDisabled || refreshRequired}
      input={{
        label: 'Cancellation reason',
        placeholder: 'Enter a reason for cancellation',
        maxLength: 255,
        multiline: true,
        rows: 3,
      }}
    >
      <dl className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{isExpense ? 'Category' : 'Reason'}</dt>
          <dd className="mt-1 text-slate-800">{isExpense ? record.category : record.reason}</dd>
        </div>
        {isExpense && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Description</dt>
            <dd className="mt-1 text-slate-800">{record.description || '—'}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recorded by</dt>
          <dd className="mt-1 text-slate-800">{record.cashierName || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Original shift</dt>
          <dd className="mt-1 text-slate-800">
            {record.shiftId == null
              ? (isExpense ? 'No shift · record only' : 'Outside shift / record only')
              : `#${record.shiftId} · ${formatShiftStatus(record.originalShiftStatus)}`}
          </dd>
        </div>
        {isExpense && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Drawer source</dt>
            <dd className="mt-1 text-slate-800">{formatDrawerSource(record.drawerSource)}</dd>
          </div>
        )}
        {!isExpense && record.bankAccountName && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bank account</dt>
            <dd className="mt-1 text-slate-800">{record.bankAccountName}</dd>
          </div>
        )}
      </dl>
      {refreshRequired && (
        <div className="mt-4 rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning" role="alert">
          <p>Could not confirm the latest transaction status. Refresh it before retrying.</p>
          <Button type="button" variant="secondary" className="mt-3" onClick={onRefreshStatus} disabled={busy}>
            Refresh transaction status
          </Button>
        </div>
      )}
    </ConfirmDialog>
  );
};

export default FinancialRecordCancelDialog;
