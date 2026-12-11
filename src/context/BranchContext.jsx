import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { branchesAPI } from "../api/branches.api";
import { useAuth } from "../context/AuthContext";
import { cacheBranches, getCachedBranches } from "../offline/db";

const BranchContext = createContext(null);

const numericId = (value) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const scopeFor = (user) => {
  const scope = user?.authorization?.branchScope;
  if (scope?.mode === "ALL" || scope?.mode === "SELECTED" || scope?.mode === "UNASSIGNED") {
    return scope;
  }
  if (user?.role === "ADMIN") return { mode: "ALL", branchIds: [] };
  const branchId = numericId(user?.branchId);
  return branchId ? { mode: "SELECTED", branchIds: [branchId] } : { mode: "UNASSIGNED", branchIds: [] };
};

const filterAllowed = (list, scope) => {
  const active = list.filter((branch) => Number(branch.id) > 0 && branch.active !== false);
  if (scope.mode === "ALL") return active;
  if (scope.mode !== "SELECTED") return [];
  const allowed = new Set((scope.branchIds || []).map(Number));
  return active.filter((branch) => allowed.has(Number(branch.id)));
};

const BranchProvider = ({ children }) => {
  const { user, isOnline, hasOnlineSession } = useAuth();
  const scope = useMemo(() => scopeFor(user), [user]);
  const scopeMode = scope.mode;
  const allowedBranchIds = useMemo(
    () => (scope.branchIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0),
    [scope]
  );

  const [branches, setBranches] = useState([]);
  const [loadingBranches, setLoadingBranches] = useState(true);
  const [storedSelectedBranchId, setStoredSelectedBranchId] = useState(() => numericId(localStorage.getItem("branchId")));
  const selectedBranchRef = useRef(storedSelectedBranchId);
  selectedBranchRef.current = storedSelectedBranchId;

  const selectedBranchId = useMemo(() => {
    if (scopeMode === "SELECTED" && allowedBranchIds.length === 1) {
      return branches.some((branch) => Number(branch.id) === allowedBranchIds[0]) ? allowedBranchIds[0] : 0;
    }
    const activeIds = new Set(branches.map((branch) => Number(branch.id)));
    if (storedSelectedBranchId && activeIds.has(storedSelectedBranchId)) return storedSelectedBranchId;
    if (scopeMode === "SELECTED" && allowedBranchIds.length > 1) {
      return allowedBranchIds.find((id) => activeIds.has(id)) || 0;
    }
    return branches.length ? Number(branches[0].id) : 0;
  }, [allowedBranchIds, branches, scopeMode, storedSelectedBranchId]);

  const canSwitchBranches = branches.length > 1
    && (scopeMode === "ALL" || (scopeMode === "SELECTED" && allowedBranchIds.length > 1));

  useEffect(() => {
    if (!user) {
      setBranches([]);
      setLoadingBranches(false);
      return undefined;
    }

    let cancelled = false;
    const setAvailableBranches = (rows) => {
      if (cancelled) return;
      const filtered = filterAllowed(Array.isArray(rows) ? rows : [], scope);
      setBranches(filtered);
      const activeIds = new Set(filtered.map((branch) => Number(branch.id)));
      const preferred = selectedBranchRef.current;
      const nextSelected = scopeMode === "SELECTED" && allowedBranchIds.length === 1
        && activeIds.has(allowedBranchIds[0])
        ? allowedBranchIds[0]
        : (preferred && activeIds.has(preferred) ? preferred : Number(filtered[0]?.id || 0));
      setStoredSelectedBranchId(nextSelected || null);
    };

    const loadBranches = async () => {
      setLoadingBranches(true);
      try {
        if (isOnline && hasOnlineSession) {
          const response = await branchesAPI.getAll(true);
          const list = Array.isArray(response.data) ? response.data : [];
          const filtered = filterAllowed(list, scope);
          await cacheBranches(filtered);
          setAvailableBranches(filtered);
          return;
        }

        setAvailableBranches(await getCachedBranches());
      } catch (error) {
        console.error("Failed to load branches", error);
        if (scopeMode === "SELECTED" && allowedBranchIds.length) {
          const cached = await getCachedBranches().catch(() => []);
          setAvailableBranches(cached);
        } else {
          setBranches([]);
          setStoredSelectedBranchId(null);
        }
      } finally {
        if (!cancelled) setLoadingBranches(false);
      }
    };

    loadBranches();
    return () => { cancelled = true; };
  }, [allowedBranchIds, hasOnlineSession, isOnline, scope, scopeMode, user]);

  useEffect(() => {
    if (selectedBranchId > 0) {
      localStorage.setItem("branchId", String(selectedBranchId));
    } else {
      localStorage.removeItem("branchId");
    }
  }, [selectedBranchId]);

  const setSelectedBranchId = (value) => {
    if (!canSwitchBranches) return;
    const next = numericId(value);
    if (!next || !branches.some((branch) => Number(branch.id) === next)) return;
    if (scopeMode === "SELECTED" && !allowedBranchIds.includes(next)) return;
    setStoredSelectedBranchId(next);
    localStorage.setItem("branchId", String(next));
  };

  return (
    <BranchContext.Provider value={{
      branches,
      selectedBranchId,
      loadingBranches,
      isAdmin: user?.role === "ADMIN",
      isSingleBranchMode: branches.length === 1,
      scopeMode,
      allowedBranchIds: scopeMode === "ALL" ? branches.map((branch) => Number(branch.id)) : allowedBranchIds,
      canSwitchBranches,
      setBranches,
      setSelectedBranchId,
    }}>
      {children}
    </BranchContext.Provider>
  );
};

const useBranch = () => {
  const context = useContext(BranchContext);
  if (!context) throw new Error("useBranch must be used within BranchProvider");
  return context;
};

export { BranchProvider, useBranch };
