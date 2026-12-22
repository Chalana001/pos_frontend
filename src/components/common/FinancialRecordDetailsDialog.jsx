import React from 'react';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { formatDrawerSource, formatShiftStatus } from '../../utils/financialCorrections';
import Button from './Button';
import FinancialStatusBadge from './FinancialStatusBadge';
import Modal from './Modal';

const Detail = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-1 break-words text-sm text-slate-800">{children ?? '—'}</dd>
  </div>
);

const FinancialRecordDetailsDialog = ({
  isOpen,
  onClose,
  record,
  kind,
  availabilityReason,
  successor,
}) => {
  if (!record) return null;
  const isExpense = kind === 'expense';
  const creatorName = record.cashierName || '—';
  const shiftLabel = record.shiftId == null
    ? (isExpense ? 'No shift · record only' : 'Outside shift / record only')
    : `Shift #${record.shiftId} · ${formatShiftStatus(record.originalShiftStatus)}`;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isExpense ? 'Expense Details' : 'Cash Drop Details'} size="md">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Transaction</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">#{record.id}</p>
          </div>
          <FinancialStatusBadge status={record.status} />
        </div>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <Detail label="Original amount">{formatCurrency(record.amount)}</Detail>
          <Detail label="Created">{record.createdAt ? formatDateTime(record.createdAt) : '—'}</Detail>
          <Detail label={isExpense ? 'Category' : 'Bank account'}>
            {isExpense ? record.category : record.bankAccountName || 'Cash / Safe'}
          </Detail>
          <Detail label={isExpense ? 'Description' : 'Cash-drop reason'}>
            {isExpense ? record.description : record.reason}
          </Detail>
          <Detail label="Recorded by">{creatorName}</Detail>
          <Detail label="Branch">{record.branchName || (record.branchId ? `#${record.branchId}` : '—')}</Detail>
          <Detail label="Original shift">{shiftLabel}</Detail>
          {isExpense && <Detail label="Drawer source">{formatDrawerSource(record.drawerSource)}</Detail>}
          {record.status === 'CANCELED' && (
            <>
              <Detail label="Cancellation reason">{record.cancelReason || '—'}</Detail>
              <Detail label="Cancelled by user ID">{record.canceledByUserId ?? '—'}</Detail>
              <Detail label="Cancelled at">{record.canceledAt ? formatDateTime(record.canceledAt) : '—'}</Detail>
            </>
          )}
          {record.replacesId != null && <Detail label="Original transaction reference">#{record.replacesId}</Detail>}
          {successor && <Detail label="Replacement reference">#{successor.id}</Detail>}
        </dl>

        {record.status === 'ACTIVE' && availabilityReason && (
          <p className="rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning" role="status">
            {availabilityReason}
          </p>
        )}

        <div className="flex justify-end border-t border-slate-200 pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  );
};

export default FinancialRecordDetailsDialog;
