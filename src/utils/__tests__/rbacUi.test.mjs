import test from 'node:test';
import assert from 'node:assert/strict';
import { apiErrorMessage, isAssignableOperationalRole } from '../rbacUi.js';

const role = (overrides = {}) => ({
  active: true,
  system: false,
  protectedRole: false,
  roleKey: 'SHIFT_LEAD',
  roleType: 'CUSTOM',
  ...overrides,
});

test('assignable role filter keeps active custom operational roles', () => {
  assert.equal(isAssignableOperationalRole(role()), true);
  assert.equal(isAssignableOperationalRole(role({ active: false })), false);
  assert.equal(isAssignableOperationalRole(role({ system: true })), false);
  assert.equal(isAssignableOperationalRole(role({ protectedRole: true })), false);
});

test('assignable role filter rejects OWNER and SUPER_ADMIN by key or type', () => {
  assert.equal(isAssignableOperationalRole(role({ roleKey: 'OWNER' })), false);
  assert.equal(isAssignableOperationalRole(role({ roleKey: 'SUPER_ADMIN' })), false);
  assert.equal(isAssignableOperationalRole(role({ roleType: 'OWNER' })), false);
  assert.equal(isAssignableOperationalRole(role({ roleType: 'SUPER_ADMIN' })), false);
});

test('API error helper preserves backend detail and message', () => {
  assert.equal(apiErrorMessage({ response: { data: { detail: 'stale version' } } }, 'fallback'), 'stale version');
  assert.equal(apiErrorMessage({ response: { data: { message: 'forbidden' } } }, 'fallback'), 'forbidden');
  assert.equal(apiErrorMessage({}, 'fallback'), 'fallback');
});
