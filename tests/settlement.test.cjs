'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');
const { historyRoute, recordId, timestamp, transfer, record } = require('./helpers/fixtures.cjs');

const patchRoute = '/rest/v1/dining_records?id=eq.' + recordId;

const statuses = [
  { expected: 'unknown', transfers: [{ from: 'A', to: 'S', amount: 200 }] },
  { expected: 'unknown', transfers: [transfer(), transfer({ settled: 'false' })] },
  { expected: 'unsettled', transfers: [transfer(), transfer({ from: 'E' })] },
  { expected: 'partial', transfers: [transfer(), transfer({ from: 'E', settled: true })] },
  { expected: 'settled', transfers: [transfer({ settled: true, settlement_method: 'cash' })] },
  { expected: 'not_required', transfers: [] },
];

for (const [index, { expected, transfers }] of statuses.entries()) {
  test('settlement status: ' + expected + (index === 1 ? ' with a non-Boolean marker' : ''), (t) => {
    const app = loadApp(t);
    assert.equal(app.run('deriveSettlementStatus(' + JSON.stringify(transfers) + ')'), expected);
  });
}

test('legacy transfers stay unknown and out of the pending filter and summary', async (t) => {
  const app = loadApp(t, { authenticated: true });
  const legacy = record([{ from: 'A', to: 'S', amount: 200 }], { restaurant: 'Legacy sample' });
  const active = record([transfer()], { id: 102, restaurant: 'Pending sample' });
  const completed = record([], { id: 103, restaurant: 'Completed sample' });
  const partial = record([transfer(), transfer({ from: 'E', settled: true })],
    { id: 104, restaurant: 'Partial sample' });
  const settled = record([transfer({ settled: true })], { id: 105, restaurant: 'Settled sample' });
  app.queue({ method: 'GET', route: historyRoute, body: [legacy, active, completed, partial, settled] });
  await app.run('loadHistory()');
  const legacyCard = app.run('recordText(history[0], true)');
  assert.match(legacyCard, /未記錄/);
  assert.doesNotMatch(legacyCard, /待付款：|全部以現金結清/);
  app.run("setHistoryFilter('pending')");
  assert.match(app.node('historyRecords').innerHTML, /Pending sample/);
  assert.match(app.node('historyRecords').innerHTML, /Partial sample/);
  assert.doesNotMatch(app.node('historyRecords').innerHTML, /Legacy sample|Completed sample|Settled sample/);
  app.run("setHistoryFilter('completed')");
  assert.match(app.node('historyRecords').innerHTML, /Completed sample/);
  assert.match(app.node('historyRecords').innerHTML, /Settled sample/);
  assert.doesNotMatch(app.node('historyRecords').innerHTML, /Legacy sample|Pending sample|Partial sample/);
});

test('first cash settlement upgrades legacy transfers and cash cancellation restores pending status', async (t) => {
  const app = loadApp(t, { authenticated: true });
  const legacy = record([{ from: 'A', to: 'S', amount: 200 }, { from: 'E', to: 'S', amount: 100 }]);
  app.queue(
    { method: 'GET', route: historyRoute, body: [legacy] },
    { method: 'PATCH', route: patchRoute, status: 204 },
    { method: 'PATCH', route: patchRoute, status: 204 },
  );
  await app.run('loadHistory()');
  // Test buttons have the same interface as the elements passed by inline handlers.
  await app.run('settleTransferCash(101, 0, document.querySelectorAll("[data-wallet-action]")[0])');
  const cash = app.requests[1].body;
  assert.equal(cash.settlement_status, 'partial');
  assert.match(cash.transfers[0].settled_at, /^\d{4}-\d{2}-\d{2}T.*Z$/);
  assert.deepEqual(cash.transfers[0], transfer({
    settled: true, settled_at: cash.transfers[0].settled_at, settlement_method: 'cash',
  }));
  assert.deepEqual(cash.transfers[1], transfer({ from: 'E', amount: 100 }));
  assert.match(app.node('historyRecords').innerHTML, /已結清｜現金/);
  await app.run('unsetTransferSettlement(101, 0, document.querySelectorAll("[data-wallet-action]")[2])');
  assert.equal(app.requests[2].body.settlement_status, 'unsettled');
  assert.deepEqual(app.requests[2].body.transfers, [transfer(), transfer({ from: 'E', amount: 100 })]);
  assert.doesNotMatch(app.node('historyRecords').innerHTML, /已結清｜現金/);
  assert.deepEqual(app.requests.map(({ method, route }) => [method, route]), [
    ['GET', historyRoute], ['PATCH', patchRoute], ['PATCH', patchRoute],
  ]);
});

test('a settled legacy transfer renders its state with an unrecorded method', (t) => {
  const app = loadApp(t);
  const legacy = { from: 'A', to: 'S', amount: 200, settled: true, settled_at: timestamp };
  assert.equal(app.run('settlementMethodLabel(' + JSON.stringify(legacy) + ')'), '未記錄');
  const card = app.run('recordText(' + JSON.stringify(record([legacy])) + ', true)');
  assert.match(card, /已結清｜未記錄｜/);
  assert.doesNotMatch(card, /settleTransfer(?:Cash|Wallet)\(/);
});

test('cash settlement retries with transfers only when the status column is missing', async (t) => {
  const app = loadApp(t, { authenticated: true });
  app.queue(
    { method: 'GET', route: historyRoute, body: [record([transfer()])] },
    { method: 'PATCH', route: patchRoute, status: 400, body: { message: 'settlement_status missing from schema cache' } },
    { method: 'PATCH', route: patchRoute, status: 204 },
  );
  await app.run('loadHistory()');
  await app.run('settleTransferCash(101, 0, document.querySelectorAll("[data-wallet-action]")[0])');
  assert.equal(app.requests[1].body.settlement_status, 'settled');
  assert.deepEqual(app.requests[2].body, { transfers: app.requests[1].body.transfers });
  assert.match(app.node('cloudStatus').textContent, /結清明細已保存/);
});
