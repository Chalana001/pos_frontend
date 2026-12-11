import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { shiftsAPI } from "../api/shifts.api";
import { useAuth } from "./AuthContext";
import { useBranch } from "./BranchContext";
import { hasPermission } from "../utils/permissions";

const ShiftContext = createContext(null);

export const ShiftProvider = ({ children }) => {
  const { user, isOnline, hasOnlineSession } = useAuth();
  const { selectedBranchId } = useBranch();

  const [activeShift, setActiveShift] = useState(null);
  const [loadingShift, setLoadingShift] = useState(true);

  const canManageBranchShifts = hasPermission(user, "MANAGE_BRANCH_SHIFTS");

  const refreshShift = useCallback(async () => {
    // 🔴 1. වෙනස: User සහ Role එක එනකම් අනිවාර්යයෙන්ම ඉන්නවා. 
    // (මේකෙන් තමයි /shifts/me 500 Error එක එන එක 100% ක් නවතින්නේ)
    if (!user || !user.role) {
      setLoadingShift(false);
      return;
    }

    if (!isOnline || !hasOnlineSession) {
      setActiveShift(null);
      setLoadingShift(false);
      return;
    }

    try {
      setLoadingShift(true);

      // Branch managers: selected branch shift
      if (canManageBranchShifts) {
        if (selectedBranchId === null || selectedBranchId === undefined || selectedBranchId === 0) {
          setActiveShift(null);
          return;
        }

        // 0 වුණත්, වෙන Branch එකක් වුණත් අදාළ කෝල් එක යනවා
        const res = await shiftsAPI.getAdminCurrent(selectedBranchId);
        setActiveShift(res.data || null);
        return;
      }

      // ✅ CASHIER: own shift
      const res = await shiftsAPI.getMine();
      setActiveShift(res.data || null);
      
    } catch (e) {
      setActiveShift(null);
    } finally {
      setLoadingShift(false);
    }
  }, [hasOnlineSession, canManageBranchShifts, isOnline, selectedBranchId, user]);

  useEffect(() => {
    refreshShift();
  }, [refreshShift]);

  const contextValue = useMemo(
    () => ({ activeShift, loadingShift, refreshShift }),
    [activeShift, loadingShift, refreshShift]
  );

  return (
    <ShiftContext.Provider value={contextValue}>
      {children}
    </ShiftContext.Provider>
  );
};

export const useShift = () => useContext(ShiftContext);
