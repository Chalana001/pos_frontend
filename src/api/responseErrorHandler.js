export const BACKEND_CONNECTION_ERROR_MESSAGE = 'Backend connection failed. Please check whether the server is running.';
let isHandlingUnauthorized = false;

export const createResponseErrorHandler = ({
  toast,
  getToken,
  clearAuth,
  notifyAuthExpired,
  clearSupportSession,
  isSupportSession,
  windowRef,
  serverUnreachableEvent,
}) => (error) => {
  const isBackgroundRequest = error.config?.meta?.background === true;

  if (!error.response) {
    error.isBackendConnectionError = true;
    error.response = {
      status: 0,
      data: {
        message: BACKEND_CONNECTION_ERROR_MESSAGE,
      },
    };
    if (typeof windowRef !== 'undefined') {
      windowRef.dispatchEvent(new CustomEvent(serverUnreachableEvent));
    }
    if (!isBackgroundRequest && error.config?.meta?.suppressErrorToast !== true) {
      toast.error(BACKEND_CONNECTION_ERROR_MESSAGE, { id: 'backend-connection-error' });
    }
    return Promise.reject(error);
  }

  if (isBackgroundRequest) {
    return Promise.reject(error);
  }

  const status = error.response.status;
  const message = error.response.data?.message || error.response.data?.detail || 'Something went wrong!';
  const code = error.response.data?.code;

  if (code === 'SUPPORT_SESSION_ENDED') {
    toast.error('This support session has ended. Open a new one from the control panel.');
    clearSupportSession();
    clearAuth();
    notifyAuthExpired();
    return Promise.reject(error);
  }
  if (code === 'SUPPORT_SESSION_READ_ONLY') {
    toast.error('Read-only support session. This change was not saved.');
    return Promise.reject(error);
  }

  if (status === 401) {
    if (!isHandlingUnauthorized) {
      isHandlingUnauthorized = true;
      toast.error('Session expired. Please log in again.');
      clearAuth();
      notifyAuthExpired();
      if (windowRef.location.pathname !== '/login') {
        windowRef.location.replace('/login');
      }
      windowRef.setTimeout(() => {
        isHandlingUnauthorized = false;
      }, 500);
    }
  } else if (status === 403 && !getToken()) {
    if (!isHandlingUnauthorized) {
      isHandlingUnauthorized = true;
      clearAuth();
      notifyAuthExpired();
      if (windowRef.location.pathname !== '/login') {
        windowRef.location.replace('/login');
      }
      windowRef.setTimeout(() => {
        isHandlingUnauthorized = false;
      }, 500);
    }
  } else if (status === 402) {
    console.warn('Subscription Expired! Redirecting to plans...');
    toast.error('Subscription Expired! Please renew your plan.');
    if (windowRef.location.pathname !== '/pricing') {
      windowRef.location.href = '/pricing';
    }
  } else if (status === 403 && error.config?.meta?.suppressErrorToast !== true) {
    toast.error("Access Denied! You don't have permission to perform this action.");
  } else if (status === 500) {
    if (error.config?.meta?.suppressErrorToast !== true) {
      toast.error(`Server Error: ${message}`);
    }
  } else if (status !== 400 && status !== 404 && error.config?.meta?.suppressErrorToast !== true) {
    toast.error(message);
  }

  if (isSupportSession() && status === 401) {
    clearSupportSession();
  }

  return Promise.reject(error);
};
