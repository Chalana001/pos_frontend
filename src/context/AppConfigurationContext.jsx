import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { appConfigurationAPI } from '../api/appConfiguration.api';
import { hasPermission } from '../utils/permissions';
import { DEFAULT_SCALE_BARCODE_CONFIG, normalizeScaleBarcodeConfig } from '../utils/scaleBarcode';
import { useAuth } from './AuthContext';
import { useBranch } from './BranchContext';

const getStorageKey = (branchId) => `app_configuration:${branchId || 'default'}`;
const normalizeQuickSaleHeldBillsMax = (value) => {
  const max = Number(value);
  if (!Number.isFinite(max) || max <= 0) return 5;
  return Math.min(5, Math.max(1, Math.floor(max)));
};

export const DEFAULT_APP_CONFIGURATION = {
  ...DEFAULT_SCALE_BARCODE_CONFIG,
  recipeItemsEnabled: true,
  weightItemsEnabled: true,
  servicesEnabled: true,
  tableManagementEnabled: true,
  dineInEnabled: true,
  categoryMode: 'MAIN_AND_SUB',
  stockOverrideMode: 'MANAGER_OVERRIDE',
  adminStockOverrideAllowed: true,
  managerStockOverrideAllowed: true,
  cashierStockOverrideAllowed: false,
  warrantyEnabled: true,
  kotEnabled: true,
  printReceiptAfterCheckout: true,
  adminWarrantyAllowed: true,
  managerWarrantyAllowed: true,
  quickSaleHeldBillsEnabled: true,
  quickSaleHeldBillsMax: 2,
  expiryAlertMonths: 2,
  cashierWarrantyAllowed: false,
};

const AppConfigurationContext = createContext(null);

const normalizeConfiguration = (value = {}) => ({
  // Scale barcode layout: cached with the rest so the till has it offline too.
  ...normalizeScaleBarcodeConfig(value),
  recipeItemsEnabled: value.recipeItemsEnabled !== false,
  weightItemsEnabled: value.weightItemsEnabled !== false,
  servicesEnabled: value.servicesEnabled !== false,
  tableManagementEnabled: value.tableManagementEnabled !== false,
  dineInEnabled: value.tableManagementEnabled === false ? false : value.dineInEnabled !== false,
  categoryMode: value.categoryMode === 'SINGLE_CATEGORY' ? 'SINGLE_CATEGORY' : 'MAIN_AND_SUB',
  stockOverrideMode: ['BLOCK', 'MANAGER_OVERRIDE', 'ALWAYS_ALLOW'].includes(value.stockOverrideMode)
    ? value.stockOverrideMode
    : 'MANAGER_OVERRIDE',
  adminStockOverrideAllowed: value.adminStockOverrideAllowed !== false,
  managerStockOverrideAllowed: value.managerStockOverrideAllowed !== false,
  cashierStockOverrideAllowed: value.cashierStockOverrideAllowed === true,
  warrantyEnabled: value.warrantyEnabled !== false,
  kotEnabled: value.kotEnabled !== false,
  printReceiptAfterCheckout: value.printReceiptAfterCheckout !== false,
  adminWarrantyAllowed: value.adminWarrantyAllowed !== false,
  managerWarrantyAllowed: value.managerWarrantyAllowed !== false,
  quickSaleHeldBillsEnabled: value.quickSaleHeldBillsEnabled !== false,
  quickSaleHeldBillsMax: Object.hasOwn(value, 'quickSaleHeldBillsMax')
    ? normalizeQuickSaleHeldBillsMax(value.quickSaleHeldBillsMax)
    : 2,
  expiryAlertMonths: [1, 2, 3, 6, 12].includes(Number(value.expiryAlertMonths))
    ? Number(value.expiryAlertMonths)
    : 2,
  cashierWarrantyAllowed: value.cashierWarrantyAllowed === true,
});

const readCachedConfigurationForBranch = (branchId) => {
  try {
    const raw = localStorage.getItem(getStorageKey(branchId));
    return raw ? normalizeConfiguration(JSON.parse(raw)) : DEFAULT_APP_CONFIGURATION;
  } catch {
    return DEFAULT_APP_CONFIGURATION;
  }
};

export const AppConfigurationProvider = ({ children }) => {
  const { user, isAuthenticated, hasOnlineSession, isOnline } = useAuth();
  const { selectedBranchId } = useBranch();
  const canReadConfiguration = hasPermission(user, 'VIEW_APP_CONFIGURATION');
  const activeBranchId = useMemo(() => {
    if (selectedBranchId && Number(selectedBranchId) > 0) return Number(selectedBranchId);
    return user?.branchId ? Number(user.branchId) : null;
  }, [selectedBranchId, user?.branchId]);
  const [configuration, setConfiguration] = useState(() => readCachedConfigurationForBranch(activeBranchId));
  const [loading, setLoading] = useState(false);

  const persistConfiguration = useCallback((value, branchId = activeBranchId) => {
    const normalized = normalizeConfiguration(value);
    setConfiguration(normalized);
    localStorage.setItem(getStorageKey(branchId), JSON.stringify(normalized));
    return normalized;
  }, [activeBranchId]);

  useEffect(() => {
    setConfiguration(readCachedConfigurationForBranch(activeBranchId));
  }, [activeBranchId]);

  const refreshConfiguration = useCallback(async () => {
    if (!isAuthenticated || !hasOnlineSession || !isOnline || !canReadConfiguration) {
      return null;
    }

    try {
      setLoading(true);
      const response = await appConfigurationAPI.get(activeBranchId);
      return persistConfiguration(response.data, activeBranchId);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, canReadConfiguration, hasOnlineSession, isAuthenticated, isOnline, persistConfiguration]);

  useEffect(() => {
    refreshConfiguration().catch(() => {
      setLoading(false);
    });
  }, [refreshConfiguration]);

  const saveConfiguration = useCallback(async (nextConfiguration) => {
    if (!activeBranchId) {
      throw new Error('Select a branch before saving app configuration');
    }
    const payload = normalizeConfiguration(nextConfiguration);
    const response = await appConfigurationAPI.update(payload, activeBranchId);
    return persistConfiguration({
      ...payload,
      ...(response.data || {}),
    }, activeBranchId);
  }, [activeBranchId, persistConfiguration]);

  const value = useMemo(() => ({
    configuration,
    loading,
    activeBranchId,
    refreshConfiguration,
    saveConfiguration,
  }), [activeBranchId, configuration, loading, refreshConfiguration, saveConfiguration]);

  return (
    <AppConfigurationContext.Provider value={value}>
      {children}
    </AppConfigurationContext.Provider>
  );
};

export const useAppConfiguration = () => {
  const context = useContext(AppConfigurationContext);
  if (!context) {
    throw new Error('useAppConfiguration must be used within AppConfigurationProvider');
  }
  return context;
};
