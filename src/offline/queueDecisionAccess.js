const createEventId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Secure random values are unavailable for the offline queue decision");
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const createQueueDecisionEvent = ({ tenantId, actorUserId, row, action, deviceId }) => {
  const resolvedActorId = Number(actorUserId);
  const resolvedBranchId = Number(row?.branchId);
  const cashierUserId = Number(row?.cashierUserId || resolvedActorId);
  const resolvedTenantId = String(tenantId || row?.tenantId || "").trim();

  if (!resolvedTenantId || !resolvedActorId || !resolvedBranchId || !cashierUserId || !deviceId) {
    throw new Error("The offline queue decision cannot be bound to a tenant, user, branch, and device");
  }
  if (!row?.clientSaleId || !["RESELECT", "DISCARD"].includes(action)) {
    throw new Error("The offline queue decision is incomplete");
  }

  const now = new Date();
  return {
    eventId: createEventId(),
    tenantId: resolvedTenantId,
    actorUserId: resolvedActorId,
    clientSaleId: String(row.clientSaleId),
    action,
    branchId: resolvedBranchId,
    cashierUserId,
    deviceId: String(deviceId),
    clientOccurredAt: now.toISOString().replace(/Z$/, ""),
    createdAt: now.toISOString(),
  };
};

export const canSubmitQueueDecisionEvent = ({
  event,
  user,
  tenantId,
  online,
  hasOnlineSession,
  isOfflineSession,
  canCreateSales,
  canRecoverSales,
}) => {
  const currentUserId = Number(user?.userId ?? user?.id);
  if (!event || !online || !hasOnlineSession || isOfflineSession || !currentUserId) return false;
  if (Number(event.actorUserId) !== currentUserId || String(event.tenantId) !== String(tenantId || "")) return false;

  return canRecoverSales || (Number(event.cashierUserId) === currentUserId && canCreateSales);
};

export const deliverQueueDecisionEvents = async ({ events, context, submit, acknowledge }) => {
  let submitted = 0;
  for (const event of events || []) {
    if (!canSubmitQueueDecisionEvent({ ...context, event })) continue;

    try {
      const response = await submit(event);
      if (response?.accepted === true && response?.eventId === event.eventId) {
        await acknowledge(event.eventId);
        submitted += 1;
      }
    } catch {
      // Leave this event pending for its actor's next authorized session.
    }
  }
  return submitted;
};
