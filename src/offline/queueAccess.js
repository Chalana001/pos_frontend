export const filterOfflineSalesForAccess = (rows, { allowedBranchIds, currentUserId, canReviewOtherCashiers }) => {
  const allowedBranches = new Set((allowedBranchIds || []).map(Number));
  const currentCashierId = Number(currentUserId);

  return (Array.isArray(rows) ? rows : []).filter((row) => {
    const branchId = Number(row.branchId);
    if (!allowedBranches.has(branchId)) return false;
    if (canReviewOtherCashiers) return true;

    const cashierUserId = Number(row.cashierUserId || currentUserId);
    return Number.isFinite(currentCashierId) && cashierUserId === currentCashierId;
  });
};
