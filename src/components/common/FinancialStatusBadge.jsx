import React from 'react';

const FinancialStatusBadge = ({ status }) => {
  const active = status === 'ACTIVE';
  const label = active ? 'Active' : 'Cancelled';
  const classes = active
    ? 'bg-slate-100 text-slate-700'
    : 'bg-danger-soft text-danger';

  return (
    <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${classes}`}>
      {label}
    </span>
  );
};

export default FinancialStatusBadge;
