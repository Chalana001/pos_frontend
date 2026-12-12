import { ordersAPI } from "../api/orders.api";
import {
  deleteOfflineQueueDecision,
  getPendingOfflineQueueDecisions,
} from "./db";
import { deliverQueueDecisionEvents, canSubmitQueueDecisionEvent } from "./queueDecisionAccess";
import { getToken, getUser } from "../utils/auth";
import { getModuleState } from "../utils/moduleAccess";
import { isSupportSession } from "../utils/supportSession";
import { isServerReachable } from "../utils/serverReachability";

let inFlightSync = null;

export const syncPendingQueueDecisionEvents = async (context) => {
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    const pending = await getPendingOfflineQueueDecisions();
    const eligible = pending.filter((event) => canSubmitQueueDecisionEvent({ ...context, event }));
    if (eligible.length === 0 || !(await isServerReachable())) return 0;

    return deliverQueueDecisionEvents({
      events: eligible,
      context,
      submit: async (event) => {
        const currentUser = getUser();
        if (
          !getToken() ||
          isSupportSession() ||
          Number(currentUser?.userId ?? currentUser?.id) !== Number(event.actorUserId) ||
          String(getModuleState().tenantId || "") !== String(event.tenantId)
        ) {
          return { accepted: false };
        }

        const request = { ...event };
        delete request.createdAt;
        return (await ordersAPI.recordOfflineQueueDecision(request)).data;
      },
      acknowledge: deleteOfflineQueueDecision,
    });
  })().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
};
