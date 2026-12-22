import { useCallback, useState } from 'react';
import { getSupportSession, isSupportSession, readSupportHeaders } from '../utils/supportSession';

const supportSessionKey = () => getSupportSession()?.startedAt ?? null;

const useSupportWriteAccess = () => {
  const [confirmedAccess, setConfirmedAccess] = useState({ sessionKey: null, writable: false });
  const activeSession = isSupportSession();
  const activeSessionKey = activeSession ? supportSessionKey() : null;
  const writable = !activeSession
    || (confirmedAccess.sessionKey === activeSessionKey && confirmedAccess.writable);

  const observeResponse = useCallback((response) => {
    if (!isSupportSession()) return;
    const headers = readSupportHeaders(response);
    if (!headers) return;
    setConfirmedAccess({ sessionKey: supportSessionKey(), writable: !headers.readOnly });
  }, []);

  return { supportWritable: writable, observeSupportResponse: observeResponse };
};

export default useSupportWriteAccess;
