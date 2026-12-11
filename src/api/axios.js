import axios from 'axios';
import toast from 'react-hot-toast';
import { getToken, clearAuth, notifyAuthExpired } from '../utils/auth';
import { clearSupportSession, isSupportSession } from '../utils/supportSession';
import { SERVER_UNREACHABLE_EVENT } from '../utils/networkEvents';
import { createResponseErrorHandler } from './responseErrorHandler';

const BACKEND_CONNECTION_ERROR_MESSAGE = 'Backend connection failed. Please check whether the server is running.';
const TOAST_DEDUPE_MS = 3000;
const recentErrorToasts = new Map();
const originalToastError = toast.error.bind(toast);
let lastBackendConnectionErrorAt = 0;

toast.error = (message, options = {}) => {
  const normalizedMessage = typeof message === 'string' ? message : String(message || 'Something went wrong!');
  const dedupeKey = options.id || normalizedMessage;
  const now = Date.now();

  if (
    lastBackendConnectionErrorAt &&
    now - lastBackendConnectionErrorAt < TOAST_DEDUPE_MS &&
    normalizedMessage !== BACKEND_CONNECTION_ERROR_MESSAGE
  ) {
    return dedupeKey;
  }

  if (normalizedMessage === BACKEND_CONNECTION_ERROR_MESSAGE || options.id === 'backend-connection-error') {
    lastBackendConnectionErrorAt = now;
  }

  const lastShownAt = recentErrorToasts.get(dedupeKey) || 0;

  if (now - lastShownAt < TOAST_DEDUPE_MS) {
    return dedupeKey;
  }

  recentErrorToasts.set(dedupeKey, now);
  return originalToastError(normalizedMessage, {
    ...options,
    id: options.id || dedupeKey,
  });
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // A support-session token already names its tenant, and TenantFilter rejects a
    // request whose header disagrees with the token, so on those, let the token decide.
    if (!isSupportSession()) {
      const hostname = window.location.hostname;
      const tenantId = hostname.split('.')[0];

      if (tenantId && tenantId !== 'www' && tenantId !== 'localhost' && tenantId !== '127') {
        config.headers['X-Tenant-ID'] = tenantId;
      }
    }

    const selectedBranchId = localStorage.getItem("branchId");
    if (selectedBranchId && Number.isInteger(Number(selectedBranchId)) && Number(selectedBranchId) > 0) {
      config.headers["X-Branch-ID"] = String(Number(selectedBranchId));
    } else {
      delete config.headers["X-Branch-ID"];
    }

    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * In-flight de-duplication for write requests.
 *
 * Cashiers double-click buttons out of Windows habit, and a `setLoading(true)`
 * guard does not stop them: React state updates are asynchronous, so both
 * clicks run the handler before the button ever re-renders as disabled. Two
 * identical POSTs go out and two rows are created.
 *
 * While a write request is in flight, an identical one (same method, URL,
 * query params and body) is not sent again, the caller is handed the *same*
 * promise, so the second click resolves with the first click's response and the
 * UI behaves exactly as if the user clicked once.
 *
 * This is in-flight only, with no time window, so it has no false positives: a
 * genuinely repeated action later still goes to the server. Clicks that land
 * after the first response has already arrived are caught by the backend's
 * DuplicateRequestFilter instead.
 */
const inFlightWrites = new Map();

const canFingerprint = (data) =>
  data === undefined ||
  data === null ||
  typeof data === 'string' ||
  typeof data === 'number' ||
  typeof data === 'boolean' ||
  (typeof data === 'object' &&
    !(data instanceof FormData) &&
    !(data instanceof Blob) &&
    !(data instanceof ArrayBuffer) &&
    !(data instanceof URLSearchParams));

const fingerprint = (method, url, data, config) => {
  try {
    return [
      method,
      url,
      JSON.stringify(config?.params ?? null),
      typeof data === 'string' ? data : JSON.stringify(data ?? null),
    ].join('|');
  } catch {
    // Circular or otherwise non-serialisable payload. Do not de-duplicate.
    return null;
  }
};

const shareInFlight = (key, send) => {
  if (!key) return send();

  const existing = inFlightWrites.get(key);
  if (existing) return existing;

  const pending = send().finally(() => {
    inFlightWrites.delete(key);
  });

  inFlightWrites.set(key, pending);
  return pending;
};

// (url, data, config)
['post', 'put', 'patch'].forEach((method) => {
  const send = api[method].bind(api);
  api[method] = (url, data, config) =>
    shareInFlight(
      canFingerprint(data) ? fingerprint(method, url, data, config) : null,
      () => send(url, data, config)
    );
});

// (url, config)
const sendDelete = api.delete.bind(api);
api.delete = (url, config) =>
  shareInFlight(fingerprint('delete', url, null, config), () => sendDelete(url, config));

const handleResponseError = createResponseErrorHandler({
  toast,
  getToken,
  clearAuth,
  notifyAuthExpired,
  clearSupportSession,
  isSupportSession,
  windowRef: typeof window === 'undefined' ? undefined : window,
  serverUnreachableEvent: SERVER_UNREACHABLE_EVENT,
});

api.interceptors.response.use(
  (response) => response,
  (error) => handleResponseError(error)
);

export default api;
