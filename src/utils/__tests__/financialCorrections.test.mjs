import test from 'node:test';
import assert from 'node:assert/strict';

import {
  correctionModuleIsEnabled,
  getCorrectionAvailability,
} from '../financialCorrections.js';

const expenseUser = (id, permissions) => ({
  id,
  authorization: { effectivePermissionKeys: permissions },
});

const expense = (overrides = {}) => ({
  id: 10,
  status: 'ACTIVE',
  drawerSource: 'DRAWER',
  shiftId: 20,
  originalShiftStatus: 'OPEN',
  cashierId: 4,
  ...overrides,
});

const availability = (record, user, kind = 'expense') => getCorrectionAvailability({
  record,
  user,
  kind,
  moduleEnabled: true,
  online: true,
});

test('own correction requires the exact effective key and persisted ownership', () => {
  const own = expenseUser(4, ['finance.expenses.cancel.own', 'finance.expenses.record']);
  assert.deepEqual(availability(expense(), own), {
    canCancel: true,
    canRemake: true,
    reason: '',
  });

  const other = expenseUser(5, ['finance.expenses.cancel.own', 'finance.expenses.record']);
  assert.equal(availability(expense(), other).canCancel, false);
});

test('any correction grant authorizes another creator without role fallback', () => {
  const manager = expenseUser(5, ['finance.expenses.cancel.any', 'finance.expenses.record']);
  assert.equal(availability(expense(), manager).canRemake, true);

  const roleOnly = { id: 5, role: 'ADMIN' };
  assert.equal(availability(expense(), roleOnly).canCancel, false);
});

test('closed, unknown and no-shift drawer expenses are ineligible', () => {
  const owner = expenseUser(4, ['finance.expenses.cancel.own', 'finance.expenses.record']);
  assert.match(availability(expense({ originalShiftStatus: 'CLOSED' }), owner).reason, /closed/);
  assert.match(availability(expense({ drawerSource: 'UNKNOWN' }), owner).reason, /unknown/);
  assert.equal(availability(expense({ drawerSource: 'DRAWER', shiftId: null, originalShiftStatus: null }), owner).canCancel, false);
});

test('cash-drop remake retains the original shift class and required permissions', () => {
  const row = {
    id: 10,
    status: 'ACTIVE',
    shiftId: 20,
    originalShiftStatus: 'OPEN',
    cashierUserId: 4,
  };
  const owner = expenseUser(4, [
    'finance.cash-drops.cancel.own',
    'finance.cash-drops.record',
    'operations.shifts.self',
  ]);
  assert.equal(availability(row, owner, 'cashDrop').canRemake, true);
  assert.equal(availability({ ...row, originalShiftStatus: 'CLOSED' }, owner, 'cashDrop').canCancel, false);

  const outside = { ...row, shiftId: null, originalShiftStatus: null };
  const withoutOutsideGrant = expenseUser(4, ['finance.cash-drops.cancel.own', 'finance.cash-drops.record']);
  assert.equal(availability(outside, withoutOutsideGrant, 'cashDrop').canRemake, false);
});

test('module and connection state must be explicitly available', () => {
  assert.equal(correctionModuleIsEnabled(false, new Set(['EXPENSES_CORRECTIONS']), 'EXPENSES_CORRECTIONS'), false);
  assert.equal(correctionModuleIsEnabled(true, new Set(['EXPENSES_CORRECTIONS']), 'EXPENSES_CORRECTIONS'), true);

  const owner = expenseUser(4, ['finance.expenses.cancel.own', 'finance.expenses.record']);
  assert.equal(getCorrectionAvailability({
    record: expense(),
    user: owner,
    kind: 'expense',
    moduleEnabled: true,
    online: false,
  }).canCancel, false);
  assert.equal(getCorrectionAvailability({
    record: expense(),
    user: owner,
    kind: 'expense',
    moduleEnabled: true,
    online: true,
    supportWritable: false,
  }).canCancel, false);
});
