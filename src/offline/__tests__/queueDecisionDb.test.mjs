import "fake-indexeddb/auto";
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../db.js", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const bundledDatabase = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const {
  deleteOfflineSaleWithQueueDecision,
  deleteOfflineQueueDecision,
  getPendingOfflineQueueDecisions,
  offlineDb,
  updateOfflineSaleWithQueueDecision,
} = await import(bundledDatabase);

beforeEach(async () => {
  await Promise.all(offlineDb.tables.map((table) => table.clear()));
});

after(async () => {
  offlineDb.close();
  await offlineDb.delete();
});

const sale = (overrides = {}) => ({
  clientSaleId: "sale-1",
  tenantId: "shop-one",
  branchId: 3,
  cashierUserId: 7,
  payload: { items: [{ itemId: 12, batchId: null }] },
  itemsPreview: [{ itemId: 12, batchId: null }],
  lastError: "old failure",
  createdAt: "2026-12-12T12:00:00.000Z",
  ...overrides,
});

const event = (eventId, action = "RESELECT") => ({
  eventId,
  tenantId: "shop-one",
  actorUserId: 7,
  clientSaleId: "sale-1",
  action,
  branchId: 3,
  cashierUserId: 7,
  deviceId: "device-1",
  clientOccurredAt: "2026-12-12T12:01:00",
  createdAt: "2026-12-12T12:01:00.000Z",
});

test("reselection and its metadata event commit together", async () => {
  await offlineDb.offlineSales.put(sale());
  await updateOfflineSaleWithQueueDecision("sale-1", {
    payload: { items: [{ itemId: 12, batchId: 88 }] },
    itemsPreview: [{ itemId: 12, batchId: 88 }],
    lastError: null,
  }, event("event-reselect"));

  const saved = await offlineDb.offlineSales.get("sale-1");
  const pending = await getPendingOfflineQueueDecisions();
  assert.equal(saved.payload.items[0].batchId, 88);
  assert.equal(saved.lastError, null);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].eventId, "event-reselect");
  assert.equal("payload" in pending[0], false);
});

test("failed outbox insertion rolls back reselection and leaves the queue row unchanged", async () => {
  const original = sale();
  await offlineDb.offlineSales.put(original);
  await offlineDb.offlineQueueDecisionOutbox.put(event("duplicate-event"));

  await assert.rejects(() => updateOfflineSaleWithQueueDecision("sale-1", {
    payload: { items: [{ itemId: 12, batchId: 99 }] },
    itemsPreview: [{ itemId: 12, batchId: 99 }],
    lastError: null,
  }, event("duplicate-event")));

  assert.deepEqual(await offlineDb.offlineSales.get("sale-1"), original);
  assert.equal((await getPendingOfflineQueueDecisions()).length, 1);
});

test("discard and its metadata event commit together", async () => {
  await offlineDb.offlineSales.put(sale());
  const removed = await deleteOfflineSaleWithQueueDecision("sale-1", event("event-discard", "DISCARD"));

  assert.equal(removed, true);
  assert.equal(await offlineDb.offlineSales.get("sale-1"), undefined);
  assert.equal((await getPendingOfflineQueueDecisions())[0].action, "DISCARD");
});

test("failed outbox insertion preserves a sale targeted for discard", async () => {
  const original = sale();
  await offlineDb.offlineSales.put(original);
  await offlineDb.offlineQueueDecisionOutbox.put(event("duplicate-discard", "DISCARD"));

  await assert.rejects(() => deleteOfflineSaleWithQueueDecision("sale-1", event("duplicate-discard", "DISCARD")));

  assert.deepEqual(await offlineDb.offlineSales.get("sale-1"), original);
  assert.equal((await getPendingOfflineQueueDecisions()).length, 1);
});

test("acknowledgement removes only the accepted event ID", async () => {
  await offlineDb.offlineQueueDecisionOutbox.bulkPut([event("accepted"), event("pending")]);
  await deleteOfflineQueueDecision("accepted");

  assert.deepEqual((await getPendingOfflineQueueDecisions()).map((row) => row.eventId), ["pending"]);
});
