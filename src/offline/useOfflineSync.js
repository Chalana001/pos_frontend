import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { useShift } from "../context/ShiftContext";
import { useBranch } from "../context/BranchContext";
import { hasPermission } from "../utils/permissions";
import { isServerReachable } from "../utils/serverReachability";
import { getOfflineSales, OFFLINE_EVENTS } from "./db";
import { syncPendingQueueDecisionEvents } from "./queueDecisionAudit";
import { getModuleState } from "../utils/moduleAccess";
import { evaluateQueue, pushRows } from "./sync";
import { filterOfflineSalesForAccess } from "./queueAccess";

// The browser fires `online` when a network interface comes up, not when the server is
// reachable, DHCP, DNS and VPN are still settling for seconds after a router reboot.
// Attempting inside that window stamps every row with a lastError and hands the cashier
// a queue full of red text for a problem that fixed itself.
const SETTLE_AFTER_RECONNECT_MS = 15000;
// A fresh page load has nothing to settle; the network is already whatever it is.
const SETTLE_ON_MOUNT_MS = 3000;

const BACKOFF_STEPS_MS = [30000, 60000, 120000, 300000];

/**
 * Pushes the offline queue on its own, so nobody has to remember to.
 *
 * Queued sales used to sit in IndexedDB until a human opened /offline-sales and pressed a
 * button, and those rows are the only copy of themselves, so the longer they sit the
 * more chances there are to lose them.
 *
 * Deliberately conservative about what it sends: only rows that are ready, and never one
 * a human has already watched fail. Silently retrying a failure churns without making
 * progress. The point is to be invisible when it works and quiet when it cannot.
 */
export const useOfflineSync = () => {
  const { user, isOnline, hasOnlineSession, isOfflineSession, loading } = useAuth();
  const { activeShift, loadingShift } = useShift();
  const { branches, loadingBranches } = useBranch();
  const allowedBranchIds = useMemo(() => branches.map((branch) => Number(branch.id)), [branches]);

  const [status, setStatus] = useState("idle");

  const timerRef = useRef(null);
  const decisionTimerRef = useRef(null);
  const backoffIndexRef = useRef(0);
  const runningRef = useRef(false);
  const decisionRunningRef = useRef(false);
  const hasAttemptedRef = useRef(false);
  // Lets the timer call the latest attempt without scheduleAttempt depending on it,
  // which would otherwise be a cycle: attempt -> backoff -> schedule -> attempt.
  const attemptRef = useRef(null);
  const decisionAttemptRef = useRef(null);

  const canImportOfflineSales = hasPermission(user, "ACCESS_POS");
  const canReviewOtherCashiers = hasPermission(user, "MANAGE_OFFLINE_SALES_QUEUE");
  const canSyncDecisions =
    !loading && isOnline && hasOnlineSession && !isOfflineSession && !!user &&
    (canImportOfflineSales || canReviewOtherCashiers);

  // Auth re-bootstraps on reconnect and the shift refetches with it. Evaluating before
  // those settle resolves every row as "no open shift" and reports a false blockage.
  const canSync =
    !loading && !loadingShift && !loadingBranches && isOnline && hasOnlineSession && !isOfflineSession && !!user && canImportOfflineSales;

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleAttempt = useCallback((delayMs) => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      attemptRef.current?.();
    }, delayMs);
  }, [clearTimer]);

  const clearDecisionTimer = useCallback(() => {
    if (decisionTimerRef.current) {
      window.clearTimeout(decisionTimerRef.current);
      decisionTimerRef.current = null;
    }
  }, []);

  const scheduleDecisionAttempt = useCallback((delayMs) => {
    clearDecisionTimer();
    decisionTimerRef.current = window.setTimeout(() => {
      decisionTimerRef.current = null;
      decisionAttemptRef.current?.();
    }, delayMs);
  }, [clearDecisionTimer]);

  const attemptDecisionSync = useCallback(async () => {
    if (decisionRunningRef.current || !canSyncDecisions) return;
    decisionRunningRef.current = true;
    try {
      await syncPendingQueueDecisionEvents({
        user,
        tenantId: getModuleState().tenantId,
        online: isOnline,
        hasOnlineSession,
        isOfflineSession,
        canCreateSales: canImportOfflineSales,
        canRecoverSales: canReviewOtherCashiers,
      });
    } catch (error) {
      console.warn("Offline queue decision sync failed; events remain pending", error);
    } finally {
      decisionRunningRef.current = false;
      if (canSyncDecisions) scheduleDecisionAttempt(60000);
    }
  }, [canImportOfflineSales, canReviewOtherCashiers, canSyncDecisions, hasOnlineSession, isOfflineSession, isOnline, scheduleDecisionAttempt, user]);

  const scheduleBackoff = useCallback(() => {
    const index = Math.min(backoffIndexRef.current, BACKOFF_STEPS_MS.length - 1);
    backoffIndexRef.current = index + 1;
    setStatus("backoff");
    scheduleAttempt(BACKOFF_STEPS_MS[index]);
  }, [scheduleAttempt]);

  const attempt = useCallback(async () => {
    if (runningRef.current) return;
    if (!canSync) {
      setStatus("waiting");
      return;
    }

    const queueRows = await getOfflineSales();
    const visibleRows = filterOfflineSalesForAccess(queueRows, {
      allowedBranchIds,
      currentUserId: user?.userId,
      canReviewOtherCashiers,
    });
    if (visibleRows.length === 0) {
      backoffIndexRef.current = 0;
      setStatus("idle");
      return;
    }

    runningRef.current = true;
    try {
      setStatus("probing");
      if (!(await isServerReachable())) {
        // Nothing is touched: no row is marked failed merely because the server is down.
        scheduleBackoff();
        return;
      }

      setStatus("evaluating");
      const { rows, readyRows } = await evaluateQueue({
        online: true,
        canReviewOtherCashiers,
        allowedBranchIds,
        activeShift,
        currentUserId: user?.userId,
        queueRows,
      });

      const autoPushableRows = readyRows.filter((row) => !row.lastError);
      if (autoPushableRows.length === 0) {
        backoffIndexRef.current = 0;
        // Rows are here but none can go unattended: they need a shift opened, or a human
        // to look at a failure. The queue page and the header badge already say so.
        setStatus(rows.length > 0 ? "blocked" : "idle");
        return;
      }

      setStatus("pushing");
      const { imported, failed } = await pushRows(autoPushableRows);
      backoffIndexRef.current = 0;

      if (imported > 0) {
        toast.success(`${imported} offline sale${imported === 1 ? "" : "s"} synced automatically.`);
      }
      setStatus(failed > 0 ? "blocked" : "idle");
    } catch (error) {
      console.error("Automatic offline sync failed", error);
      scheduleBackoff();
    } finally {
      runningRef.current = false;
    }
  }, [activeShift, allowedBranchIds, canReviewOtherCashiers, canSync, scheduleBackoff, user?.userId]);

  useEffect(() => {
    attemptRef.current = attempt;
  }, [attempt]);

  useEffect(() => {
    decisionAttemptRef.current = attemptDecisionSync;
  }, [attemptDecisionSync]);

  useEffect(() => {
    if (!canSyncDecisions) {
      clearDecisionTimer();
      return;
    }
    scheduleDecisionAttempt(SETTLE_ON_MOUNT_MS);
  }, [canSyncDecisions, clearDecisionTimer, scheduleDecisionAttempt]);

  // Becoming able to sync is the trigger: a fresh mount with a queue left over, a
  // reconnection, or signing back in after a PIN session.
  useEffect(() => {
    if (!canSync) {
      clearTimer();
      setStatus("waiting");
      return;
    }

    const delayMs = hasAttemptedRef.current ? SETTLE_AFTER_RECONNECT_MS : SETTLE_ON_MOUNT_MS;
    hasAttemptedRef.current = true;
    backoffIndexRef.current = 0;
    scheduleAttempt(delayMs);
  }, [canSync, clearTimer, scheduleAttempt]);

  // A sale queued while the server happens to be up should not wait for the next trigger.
  useEffect(() => {
    const handler = () => {
      if (canSync) scheduleAttempt(SETTLE_ON_MOUNT_MS);
    };
    window.addEventListener(OFFLINE_EVENTS.OFFLINE_SALES_CHANGED, handler);
    return () => window.removeEventListener(OFFLINE_EVENTS.OFFLINE_SALES_CHANGED, handler);
  }, [canSync, scheduleAttempt]);

  useEffect(() => {
    const handler = () => {
      if (canSyncDecisions) scheduleDecisionAttempt(0);
    };
    window.addEventListener(OFFLINE_EVENTS.QUEUE_DECISIONS_CHANGED, handler);
    return () => window.removeEventListener(OFFLINE_EVENTS.QUEUE_DECISIONS_CHANGED, handler);
  }, [canSyncDecisions, scheduleDecisionAttempt]);

  useEffect(() => () => {
    clearTimer();
    clearDecisionTimer();
  }, [clearTimer, clearDecisionTimer]);

  return { status };
};

export default useOfflineSync;
