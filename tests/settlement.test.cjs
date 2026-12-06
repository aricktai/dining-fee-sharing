'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');
const { historyRoute, recordId, timestamp, transfer, record } = require('./helpers/fixtures.cjs');

const cashRoute = '/rest/v1/rpc/set_transfer_cash';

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
  const cash = transfer({ settled: true, settled_at: timestamp, settlement_method: 'cash' });
  const other = transfer({ from: 'E', amount: 100 });
  app.queue(
    { method: 'GET', route: historyRoute, body: [legacy] },
    { method: 'POST', route: cashRoute, body: { already_processed: false } },
    { method: 'GET', route: historyRoute, body: [record([cash,other], {settlement_status:'partial'})] },
    { method: 'POST', route: cashRoute, body: { already_processed: false } },
    { method: 'GET', route: historyRoute, body: [record([transfer(),other], {settlement_status:'unsettled'})] },
  );
  await app.run('loadHistory()');
  // Test buttons have the same interface as the elements passed by inline handlers.
  await app.run('settleTransferCash(101, 0, document.querySelectorAll("[data-wallet-action]")[0])');
  assert.deepEqual(app.requests[1].body, {p_dining_record_id:recordId,p_transfer_index:0,p_settled:true});
  assert.equal(app.run('history[0].settlement_status'), 'partial');
  assert.deepEqual(app.read('history[0].transfers'),[cash,other]);
  assert.match(app.node('historyRecords').innerHTML, /已結清｜現金/);
  await app.run('unsetTransferSettlement(101, 0, document.querySelectorAll("[data-wallet-action]")[2])');
  assert.deepEqual(app.requests[3].body, {p_dining_record_id:recordId,p_transfer_index:0,p_settled:false,p_expected_settled_at:timestamp});
  assert.equal(app.run('history[0].settlement_status'), 'unsettled');
  assert.deepEqual(app.read('history[0].transfers'), [transfer(), other]);
  assert.doesNotMatch(app.node('historyRecords').innerHTML, /已結清｜現金/);
  assert.deepEqual(app.requests.map(({ method, route }) => [method, route]), [
    ['GET', historyRoute], ['POST', cashRoute], ['GET', historyRoute], ['POST', cashRoute], ['GET', historyRoute],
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

test('cash RPC conflict refreshes state without retrying the old PATCH', async (t) => {
  const app = loadApp(t, { authenticated: true });
  app.queue(
    { method: 'GET', route: historyRoute, body: [record([transfer()])] },
    { method: 'POST', route: cashRoute, status: 409, body: { message: 'wallet settlement must be reversed' } },
    { method: 'GET', route: historyRoute, body: [record([transfer({settled:true, settlement_method:'wallet'})])] },
  );
  await app.run('loadHistory()');
  await app.run('settleTransferCash(101, 0, document.querySelectorAll("[data-wallet-action]")[0])');
  assert.deepEqual(app.requests.map(r=>r.method), ['GET','POST','GET']);
  assert.match(app.alerts[0], /操作遭拒[\s\S]*wallet settlement/);
  assert.match(app.node('historyRecords').innerHTML, /已結清｜A 錢包/);
});
