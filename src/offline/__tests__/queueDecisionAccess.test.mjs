import assert from "node:assert/strict";
import test from "node:test";
import {
  canSubmitQueueDecisionEvent,
  createQueueDecisionEvent,
  deliverQueueDecisionEvents,
} from "../queueDecisionAccess.js";

const baseEvent = {
  eventId: "event-1",
  tenantId: "shop-one",
  actorUserId: 7,
  clientSaleId: "sale-1",
  action: "DISCARD",
  branchId: 4,
  cashierUserId: 7,
  deviceId: "device-1",
  clientOccurredAt: "2026-12-12T12:00:00",
};

const onlineSession = {
  user: { userId: 7 },
  tenantId: "shop-one",
  online: true,
  hasOnlineSession: true,
  isOfflineSession: false,
  canCreateSales: true,
  canRecoverSales: false,
};

test("queue decision metadata is bound to the local actor, tenant, sale, and device", () => {
  const event = createQueueDecisionEvent({
    tenantId: "shop-one",
    actorUserId: 7,
    row: { clientSaleId: "sale-1", branchId: 4, cashierUserId: 7 },
    action: "RESELECT",
    deviceId: "device-1",
  });

  assert.ok(event.eventId);
  assert.equal(event.tenantId, "shop-one");
  assert.equal(event.actorUserId, 7);
  assert.equal(event.clientSaleId, "sale-1");
  assert.equal(event.cashierUserId, 7);
  assert.equal(event.branchId, 4);
  assert.equal(event.action, "RESELECT");
  assert.equal(event.deviceId, "device-1");
  assert.equal("payload" in event, false);
  assert.equal("amount" in event, false);
});

test("events submit only in the matching authenticated tenant and user session", () => {
  assert.equal(canSubmitQueueDecisionEvent({ ...onlineSession, event: baseEvent }), true);
  assert.equal(canSubmitQueueDecisionEvent({ ...onlineSession, event: baseEvent, user: { userId: 8 } }), false);
  assert.equal(canSubmitQueueDecisionEvent({ ...onlineSession, event: baseEvent, tenantId: "shop-two" }), false);
  assert.equal(canSubmitQueueDecisionEvent({ ...onlineSession, event: baseEvent, hasOnlineSession: false }), false);
  assert.equal(canSubmitQueueDecisionEvent({ ...onlineSession, event: baseEvent, isOfflineSession: true }), false);
});

test("cashier grant only submits own decisions while recovery grant allows reviewed queues", () => {
  const otherCashierEvent = { ...baseEvent, cashierUserId: 12 };
  assert.equal(canSubmitQueueDecisionEvent({ ...onlineSession, event: otherCashierEvent }), false);
  assert.equal(canSubmitQueueDecisionEvent({
    ...onlineSession,
    event: otherCashierEvent,
    canRecoverSales: true,
  }), true);
  assert.equal(canSubmitQueueDecisionEvent({
    ...onlineSession,
    event: baseEvent,
    canCreateSales: false,
    canRecoverSales: false,
  }), false);
});

test("unbound queue metadata fails closed rather than creating an unscoped event", () => {
  assert.throws(() => createQueueDecisionEvent({
    tenantId: null,
    actorUserId: 7,
    row: { clientSaleId: "sale-1", branchId: 4, cashierUserId: 7 },
    action: "DISCARD",
    deviceId: "device-1",
  }), /cannot be bound/);
});

test("delivery only acknowledges a matching server acceptance and leaves rejected events pending", async () => {
  const pending = [
    baseEvent,
    { ...baseEvent, eventId: "event-2", tenantId: "other-shop" },
    { ...baseEvent, eventId: "event-3" },
  ];
  const acknowledged = [];
  const calls = [];

  const submitted = await deliverQueueDecisionEvents({
    events: pending,
    context: onlineSession,
    submit: async (event) => {
      calls.push(event.eventId);
      if (event.eventId === "event-3") throw new Error("network failure");
      return { accepted: true, eventId: event.eventId };
    },
    acknowledge: async (eventId) => acknowledged.push(eventId),
  });

  assert.equal(submitted, 1);
  assert.deepEqual(calls, ["event-1", "event-3"]);
  assert.deepEqual(acknowledged, ["event-1"]);
});
