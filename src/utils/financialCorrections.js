import { hasPermission } from './permissions.js';

const PERMISSION_KEYS = {
  expense: {
    own: 'finance.expenses.cancel.own',
    any: 'finance.expenses.cancel.any',
    record: 'finance.expenses.record',
  },
  cashDrop: {
    own: 'finance.cash-drops.cancel.own',
    any: 'finance.cash-drops.cancel.any',
    record: 'finance.cash-drops.record',
    outsideShift: 'finance.cash-drops.outside-shift',
    shiftSelf: 'operations.shifts.self',
    shiftManage: 'operations.shifts.manage',
  },
};

export const hasEffectivePermission = (user, permissionKey) =>
  Array.isArray(user?.authorization?.effectivePermissionKeys)
  && hasPermission(user, permissionKey);

export const formatDrawerSource = (source) => {
  if (source === 'DRAWER') return 'Cash Drawer';
  if (source === 'NON_DRAWER') return 'Not from drawer';
  return 'Unknown';
};

export const formatShiftStatus = (status) => {
  if (status === 'OPEN') return 'Open';
  if (status === 'CLOSED') return 'Closed';
  return 'Status unavailable';
};

const sameId = (left, right) => left != null && right != null && String(left) === String(right);

const creatorIdFor = (record, kind) => kind === 'expense' ? record?.cashierId : record?.cashierUserId;

const permissionMessage = (kind) => kind === 'expense'
  ? 'You do not have permission to correct this expense.'
  : 'You do not have permission to correct this cash drop.';

export const getCorrectionAvailability = ({
  record,
  user,
  kind,
  moduleEnabled,
  online,
  supportWritable = true,
}) => {
  const keys = PERMISSION_KEYS[kind];
  if (!keys || !record) return { canCancel: false, canRemake: false, reason: 'Correction details are unavailable.' };
  if (moduleEnabled !== true) {
    const reason = moduleEnabled === false
      ? 'Corrections are not enabled for this shop.'
      : 'Correction module availability is being checked.';
    return { canCancel: false, canRemake: false, reason };
  }
  if (!online) return { canCancel: false, canRemake: false, reason: 'An internet connection is required.' };
  if (!supportWritable) return { canCancel: false, canRemake: false, reason: 'Read-only support sessions cannot correct financial records.' };
  if (record.status !== 'ACTIVE') return { canCancel: false, canRemake: false, reason: 'This transaction is already cancelled.' };
  if (kind === 'expense' && record.drawerSource !== 'DRAWER' && record.drawerSource !== 'NON_DRAWER') {
    return { canCancel: false, canRemake: false, reason: 'The original cash drawer source is unknown.' };
  }

  if (record.shiftId != null && record.originalShiftStatus !== 'OPEN') {
    const reason = record.originalShiftStatus === 'CLOSED'
      ? 'The associated shift has been closed.'
      : 'The original shift status is unavailable.';
    return { canCancel: false, canRemake: false, reason };
  }
  if (kind === 'expense' && record.shiftId == null && record.drawerSource !== 'NON_DRAWER') {
    return { canCancel: false, canRemake: false, reason: 'A drawer expense needs its original open shift.' };
  }

  const ownerId = creatorIdFor(record, kind);
  const currentUserId = user?.id ?? user?.userId;
  const hasCancelPermission = hasEffectivePermission(user, keys.any)
    || (sameId(ownerId, currentUserId) && hasEffectivePermission(user, keys.own));
  if (!hasCancelPermission) {
    return { canCancel: false, canRemake: false, reason: permissionMessage(kind) };
  }

  const canRecord = hasEffectivePermission(user, keys.record);
  if (!canRecord) {
    return { canCancel: true, canRemake: false, reason: 'You do not have permission to record a replacement.' };
  }

  if (kind === 'cashDrop') {
    if (record.shiftId == null && !hasEffectivePermission(user, keys.outsideShift)) {
      return { canCancel: true, canRemake: false, reason: 'Outside-shift cash-drop permission is required to remake this record.' };
    }
    if (record.shiftId != null) {
      const ownsShift = sameId(ownerId, currentUserId);
      const canUseShift = hasEffectivePermission(user, keys.shiftManage)
        || (ownsShift && hasEffectivePermission(user, keys.shiftSelf));
      if (!canUseShift) {
        return { canCancel: true, canRemake: false, reason: 'You do not have permission to remake a cash drop in this shift.' };
      }
    }
  }

  return { canCancel: true, canRemake: true, reason: '' };
};

export const correctionModuleIsEnabled = (loaded, moduleKeys, moduleKey) =>
  loaded === true && moduleKeys instanceof Set && moduleKeys.has(moduleKey);

export const correctionErrorMessage = (error) => {
  const code = error?.response?.data?.code;
  const serverMessage = error?.response?.data?.message || error?.response?.data?.detail;
  const messages = {
    ALREADY_CANCELED: 'This transaction is already cancelled. Refresh its latest status.',
    CLOSED_SHIFT: 'The associated shift has closed. This correction cannot be completed.',
    UNKNOWN_DRAWER_SOURCE: 'The original cash drawer source is unknown, so this expense cannot be corrected.',
    INVALID_REPLACEMENT: 'The replacement details are invalid. Check the form and try again.',
    INCONSISTENT_FINANCIAL_STATE: 'The financial record no longer matches its shift. Refresh the data before continuing.',
    UNAUTHORIZED_OPERATION: 'You do not have permission to perform this correction.',
    CONCURRENT_MODIFICATION: 'The transaction or shift changed. Refresh the data and explicitly decide whether to retry.',
    MODULE_DISABLED: 'This correction feature is not enabled for this shop.',
  };

  if (error?.isBackendConnectionError || error?.response?.status === 0) {
    return 'Backend connection failed. Please check whether the server is running.';
  }
  return messages[code] || serverMessage || 'The correction could not be completed. Refresh the record before retrying.';
};
