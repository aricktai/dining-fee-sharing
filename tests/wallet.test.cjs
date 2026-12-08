'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');
const { historyResponses, walletsRoute, settleRoute, reversalRoute, changeRoute, recordId,
  timestamp, transfer, record } = require('./helpers/fixtures.cjs');

const initialBalances = { A: 150, S: 55.25, E: 0, J: -12.34, P: 0 };
const settledTransfer = transfer({
  settled: true, settled_at: timestamp, settlement_method: 'wallet', wallet_transaction_id: 811,
});
const walletButton = 'document.querySelectorAll("[data-wallet-action]")[1]';
const cancelButton = 'document.querySelectorAll("[data-wallet-action]")[2]';
const settlementCall = 'settleTransferWallet(' + recordId + ', 0, ' + walletButton + ')';
const reversalCall = 'unsetTransferSettlement(' + recordId + ', 0, ' + cancelButton + ')';
const transactionRoute = '/rest/v1/wallet_transactions?person=eq.A&select=*&order=created_at.desc,id.desc&limit=50';

function walletResponse(balances = initialBalances) {
  return {
    method: 'GET', route: walletsRoute,
    body: Object.entries(balances).map(([person, balance]) => ({ person, balance: String(balance) })),
  };
}

test('wallet bootstrap consumes only the queued offline request', async (t) => {
  const app = loadApp(t);
  app.queue(walletResponse());
  // loadWallets catches network failures. The harness verifies the request
  // at teardown even when the application handles the rejected fetch.
  await app.run('loadWallets()');
});

test('wallet summary hides P while retaining all five balances and signs', async (t) => {
  const app = loadApp(t);
  app.queue(walletResponse());
  await app.run('loadWallets()');
  assert.deepEqual(app.read('wallets'), initialBalances);
  const summary = app.node('walletSummary').innerHTML;
  assert.doesNotMatch(summary, /<b>P<\/b>/);
  assert.match(app.node('walletManager').innerHTML, /<b>P<\/b>/);
  assert.match(summary, /wallet-negative"><b>J<\/b>.*NT\$ -12\.34/);
  assert.match(summary, /<b>E<\/b><br><span class="money">NT\$ 0/);
  assert.match(summary, /<b>S<\/b><br><span class="money">NT\$ 55\.25/);
});

test('wallet management from history reuses the current login', async t=>{
  const app=loadApp(t,{authenticated:true});
  app.queue(...historyResponses(record([transfer()])),walletResponse());
  await app.run('loadHistory()');
  await app.run('unlockWallet()');
  assert.equal(app.node('historySection').classList.contains('hidden'),true);
  assert.equal(app.node('walletSection').classList.contains('hidden'),false);
  assert.equal(app.node('loginTitle').textContent,'');
  assert.ok(app.requests.every(r=>r.method==='GET'));
});

test('150 - 200 previews -50, dispatches debtor settlement and reloads wallet and history', async (t) => {
  const app = loadApp(t, { authenticated: true });
  const after = { ...initialBalances, A: -50 };
  app.queue(
    walletResponse(), ...historyResponses(record([transfer()])),
    { method: 'POST', route: settleRoute, body: { transfers: [settledTransfer], settlement_status: 'settled' } },
    walletResponse(after), ...historyResponses(record([settledTransfer])),
  );
  await app.run('loadWallets()');
  await app.run('loadHistory()');
  await app.run(settlementCall);
  assert.match(app.confirmations[0], /A 目前錢包餘額：NT\$ 150/);
  assert.match(app.confirmations[0], /扣款後餘額：NT\$ -50/);
  assert.match(app.confirmations[0], /負數，但仍可結清/);
  const request = app.requests.find(r=>r.route===settleRoute);
  assert.deepEqual(request.body, {
    p_dining_record_id: recordId, p_transfer_index: 0, p_reference_key: 'wallet-settlement:101:0:A:S:20000:0',
  });
  assert.equal(request.authorization, 'Bearer synthetic-session');
  assert.deepEqual(app.requests.filter(({ method }) => method !== 'GET').map(({ route }) => route), [settleRoute]);
  assert.deepEqual(app.read('wallets'), after, 'Bind and render the distinct mocked balances, including the unchanged receiver');
  assert.match(app.node('historyRecords').innerHTML, /已結清｜A 錢包/);
});

test('-50 plus a mocked 500 top-up reloads 450 and shows the debtor ledger', async (t) => {
  const app = loadApp(t, { authenticated: true, prompts: ['500'] });
  const after = { ...initialBalances, A: 450 };
  app.queue(
    walletResponse({ ...initialBalances, A: -50 }),
    { method: 'POST', route: changeRoute, body: { balance: 450 } },
    walletResponse(after),
    { method: 'GET', route: transactionRoute,
      body: [{ created_at: timestamp, type: 'topup', amount: 500, balance_after: 450, note: 'Synthetic top-up' }] },
  );
  await app.run('loadWallets()');
  assert.equal(app.run('wallets.A'), -50);
  await app.run("walletChange('A', 'topup')");
  const { p_reference_key: reference, ...payload } = app.requests[1].body;
  assert.deepEqual(payload, { p_person: 'A', p_type: 'topup', p_amount: 500, p_note: '儲值' });
  assert.match(reference, /^wallet-topup:A:\d+:00000000-0000-4000-8000-000000000001$/);
  assert.deepEqual(app.read('wallets'), after);
  assert.match(app.node('walletHistory').innerHTML, /\+NT\$ 500/);
  assert.match(app.node('walletHistory').innerHTML, /餘額 NT\$ 450/);
});

test('negative wallet adjustment is sent and negative ledger amounts remain visible', async (t) => {
  const app = loadApp(t, { authenticated: true, prompts: ['-12.50', 'Synthetic correction'] });
  const after = { ...initialBalances, A: -62.5 };
  app.queue(
    { method: 'POST', route: changeRoute, body: { balance: -62.5 } },
    walletResponse(after),
    { method: 'GET', route: transactionRoute, body: [
      { created_at: timestamp, type: 'adjustment', amount: -12.5, balance_after: -62.5 },
      { created_at: timestamp, type: 'settlement', amount: -200, balance_after: -50 },
    ] },
  );
  await app.run("walletChange('A', 'adjustment')");
  assert.equal(app.requests[0].body.p_type, 'adjustment');
  assert.equal(app.requests[0].body.p_amount, -12.5);
  assert.equal(app.requests[0].body.p_note, 'Synthetic correction');
  assert.equal(app.run('wallets.A'), -62.5);
  assert.match(app.node('walletHistory').innerHTML, /wallet-negative">NT\$ -12\.5<\/span>.*人工調整/);
  assert.match(app.node('walletHistory').innerHTML, /wallet-negative">NT\$ -200<\/span>.*餐費結清/);
});

test('wallet reversal uses the original transaction reference and the next settle uses wallet_cycle', async (t) => {
  const app = loadApp(t, { authenticated: true });
  const reopened = transfer({ wallet_cycle: 1 });
  const resettled = { ...settledTransfer, wallet_cycle: 1, wallet_transaction_id: 812 };
  app.queue(
    ...historyResponses(record([settledTransfer])),
    { method: 'POST', route: reversalRoute, body: { transfers: [reopened], settlement_status: 'unsettled' } },
    walletResponse(), ...historyResponses(record([reopened])),
    { method: 'POST', route: settleRoute, body: { transfers: [resettled], settlement_status: 'settled' } },
    walletResponse({ ...initialBalances, A: -50 }), ...historyResponses(record([resettled])),
  );
  await app.run('loadHistory()');
  await app.run(reversalCall);
  assert.deepEqual(app.requests.find(r=>r.route===reversalRoute).body, {
    p_dining_record_id: recordId, p_transfer_index: 0, p_reference_key: 'wallet-reversal:811',
  });
  assert.equal(app.run('history[0].transfers[0].settled'), false);
  assert.match(app.node('historyRecords').innerHTML, /未結清/);
  await app.run(settlementCall);
  assert.equal(app.requests.find(r=>r.route===settleRoute).body.p_reference_key, 'wallet-settlement:101:0:A:S:20000:1');
  assert.equal(app.run('history[0].transfers[0].wallet_transaction_id'), 812);
});

test('in-flight wallet settlement blocks repeat clicks and an API failure permits retry with the same reference', async (t) => {
  const app = loadApp(t, { authenticated: true });
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  app.queue(
    walletResponse(), ...historyResponses(record([transfer()])),
    { method: 'POST', route: settleRoute, wait, status: 500, body: { message: 'Synthetic failure' } },
    { method: 'POST', route: settleRoute, body: { transfers: [settledTransfer], settlement_status: 'settled' } },
    walletResponse({ ...initialBalances, A: -50 }), ...historyResponses(record([settledTransfer])),
  );
  await app.run('loadWallets()');
  await app.run('loadHistory()');
  const pending = app.run(settlementCall);
  try {
    assert.ok(app.actionButtons.every((button) => button.disabled));
    await app.run(settlementCall);
    assert.equal(app.requests.filter(({ route }) => route === settleRoute).length, 1);
    assert.equal(app.confirmations.length, 1);
  } finally {
    release();
    await pending;
  }
  assert.match(app.alerts[0], /操作結果待確認[\s\S]*Synthetic failure/);
  assert.ok(app.actionButtons.every((button) => !button.disabled));
  assert.equal(app.actionButtons[1].textContent, 'A 錢包');
  assert.equal(app.run('history[0].transfers[0].settled'), false);
  assert.deepEqual(app.read('wallets'), initialBalances);
  await app.run(settlementCall);
  const attempts=app.requests.filter(r=>r.route===settleRoute);
  assert.equal(attempts.length,2);
  assert.deepEqual(attempts[0].body,attempts[1].body);
});

test('wallet actions require a local auth session before a request is made', async (t) => {
  const app = loadApp(t);
  await app.run(settlementCall);
  await app.run(reversalCall);
  await app.run("walletChange('A', 'topup')");
  assert.equal(app.requests.length, 0);
  assert.equal(app.alerts.length, 3);
  assert.ok(app.alerts.every((message) => message.includes('登入管理')));
});

test('ambiguous topup keeps the original reference and does not render success', async (t) => {
  const app = loadApp(t,{authenticated:true,prompts:['500']});
  app.queue(
    { method:'POST', route:changeRoute, status:503, body:{message:'Synthetic response lost'} },
    { method:'POST', route:changeRoute, body:{id:1,balance_after:450} },
    walletResponse({...initialBalances,A:450}),
    { method:'GET',route:transactionRoute,body:[] },
  );
  await app.run("walletChange('A','topup')");
  assert.equal(app.requests.length,1,'Unconfirmed operation must not fetch or render success');
  assert.match(app.alerts[0],/操作結果待確認/);
  assert.equal(app.run("JSON.parse(sessionStorage.getItem('dining_pending_wallet:A:topup')||'{}').p_reference_key"),
    app.requests[0].body.p_reference_key);
  await app.run("walletChange('A','topup')");
  assert.deepEqual(app.requests[1].body,app.requests[0].body);
  assert.equal(app.run('wallets.A'),450);
});

test('wallet deletion guard blocks locally and surfaces the database conflict for a stale record', async (t) => {
  const app = loadApp(t,{authenticated:true});
  const deleteRoute='/rest/v1/dining_records?id=eq.'+recordId;
  app.queue(
    ...historyResponses(record([settledTransfer])),
    ...historyResponses(record([transfer()])),
    {method:'DELETE',route:deleteRoute,status:400,body:{message:'dining_wallet_delete_blocked'}},
  );
  await app.run('loadHistory()');
  await app.run('deleteRecord('+recordId+')');
  assert.equal(app.confirmations.length,0,'Active wallet settlement must stop deletion before confirmation');
  assert.equal(app.requests.filter(r=>r.method==='DELETE').length,0,'Active wallet settlement must stop deletion before any request');
  assert.match(app.alerts[0],/請先取消相關結清/);
  await app.run('loadHistory()');
  await app.run('deleteRecord('+recordId+')');
  assert.match(app.alerts[1],/請先取消相關結清/);
  assert.equal(app.run('history.length'),1);
});
