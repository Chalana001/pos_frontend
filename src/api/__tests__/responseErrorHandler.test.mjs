import { test } from "node:test";
import assert from "node:assert/strict";
import { createResponseErrorHandler } from "../responseErrorHandler.js";

const createHarness = ({ token = "auth-token", supportSession = false } = {}) => {
  const calls = { toasts: [], clearAuth: 0, notifyAuthExpired: 0, clearSupportSession: 0, events: [], redirects: [] };
  const windowRef = {
    location: {
      pathname: "/purchases/new",
      replace(path) { calls.redirects.push(path); },
      set href(path) { calls.redirects.push(path); },
    },
    dispatchEvent(event) { calls.events.push(event.type); },
    setTimeout(callback) { callback(); },
  };
  const handler = createResponseErrorHandler({
    toast: { error(message) { calls.toasts.push(message); } },
    getToken: () => token,
    clearAuth() { calls.clearAuth += 1; },
    notifyAuthExpired() { calls.notifyAuthExpired += 1; },
    clearSupportSession() { calls.clearSupportSession += 1; },
    isSupportSession: () => supportSession,
    windowRef,
    serverUnreachableEvent: "server-unreachable",
  });
  return { calls, handler };
};

const rejected = async (handler, error) => {
  await assert.rejects(handler(error), (caught) => caught === error);
};

test("suppressed purchase 422 leaves detailed error presentation to the form", async () => {
  const { calls, handler } = createHarness();
  const error = {
    config: { meta: { suppressErrorToast: true } },
    response: { status: 422, data: { code: "DUPLICATE_PURCHASE_ROWS", duplicates: [{ rowIndex: 1, duplicateOfRowIndex: 0 }] } },
  };

  await rejected(handler, error);

  assert.deepEqual(calls.toasts, []);
  assert.equal(error.response.data.duplicates[0].rowIndex, 1);
});

test("suppressed purchase 401 still clears session and redirects", async () => {
  const { calls, handler } = createHarness();
  await rejected(handler, { config: { meta: { suppressErrorToast: true } }, response: { status: 401, data: {} } });

  assert.equal(calls.clearAuth, 1);
  assert.equal(calls.notifyAuthExpired, 1);
  assert.deepEqual(calls.redirects, ["/login"]);
  assert.deepEqual(calls.toasts, ["Session expired. Please log in again."]);
});

test("suppressed purchase 403 retains permission handling", async () => {
  const { calls, handler } = createHarness({ token: "valid-token" });
  await rejected(handler, { config: { meta: { suppressErrorToast: true } }, response: { status: 403, data: {} } });

  assert.equal(calls.clearAuth, 0);
  assert.deepEqual(calls.toasts, ["Access Denied! You don't have permission to perform this action."]);
});

test("suppressed purchase support-session error keeps specialized cleanup", async () => {
  const { calls, handler } = createHarness({ supportSession: true });
  await rejected(handler, {
    config: { meta: { suppressErrorToast: true } },
    response: { status: 401, data: { code: "SUPPORT_SESSION_ENDED" } },
  });

  assert.equal(calls.clearSupportSession, 1);
  assert.equal(calls.clearAuth, 1);
  assert.equal(calls.notifyAuthExpired, 1);
  assert.deepEqual(calls.toasts, ["This support session has ended. Open a new one from the control panel."]);
});

test("suppressed purchase 500 does not emit a generic interceptor toast", async () => {
  const { calls, handler } = createHarness();
  await rejected(handler, {
    config: { meta: { suppressErrorToast: true } },
    response: { status: 500, data: { message: "Internal detail" } },
  });

  assert.deepEqual(calls.toasts, []);
});

test("suppressed purchase network failure marks backend error without generic toast", async () => {
  const { calls, handler } = createHarness();
  const error = { config: { meta: { suppressErrorToast: true } } };
  await rejected(handler, error);

  assert.equal(error.isBackendConnectionError, true);
  assert.equal(error.response.status, 0);
  assert.deepEqual(calls.toasts, []);
  assert.deepEqual(calls.events, ["server-unreachable"]);
});

test("non-purchase 401 keeps auth cleanup and redirect behavior", async () => {
  const { calls, handler } = createHarness();
  await rejected(handler, { config: {}, response: { status: 401, data: {} } });

  assert.equal(calls.clearAuth, 1);
  assert.deepEqual(calls.redirects, ["/login"]);
});

test("non-purchase 403 keeps permission behavior", async () => {
  const { calls, handler } = createHarness({ token: "valid-token" });
  await rejected(handler, { config: {}, response: { status: 403, data: {} } });

  assert.deepEqual(calls.toasts, ["Access Denied! You don't have permission to perform this action."]);
});

test("non-purchase 500 keeps global server error toast", async () => {
  const { calls, handler } = createHarness();
  await rejected(handler, { config: {}, response: { status: 500, data: { message: "Safe message" } } });

  assert.deepEqual(calls.toasts, ["Server Error: Safe message"]);
});
