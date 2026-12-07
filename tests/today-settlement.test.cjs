'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');
const { todayRoute, walletsRoute, settleRoute, recordId, record, transfer } = require('./helpers/fixtures.cjs');

const cashRoute='/rest/v1/rpc/set_transfer_cash';
const loginRoute='/auth/v1/token?grant_type=password';
const cashButton='document.querySelectorAll("[data-wallet-action]")[0]';
const walletButton='document.querySelectorAll("[data-wallet-action]")[1]';
const settleCash=`settleTransferCash(${recordId},0,${cashButton},'today')`;
const settleWallet=`settleTransferWallet(${recordId},0,${walletButton},'today')`;
const todayResponse=(app,item)=>({method:'GET',route:todayRoute(app),body:[item]});
const loginResponse={method:'POST',route:loginRoute,body:{access_token:'synthetic-new-token'}};
const submitLogin=app=>app.run("$('historyPassword').value='synthetic-password'; doHistoryLogin()");

test('today cash unlock refreshes without paying and the second click settles',async t=>{
  const app=loadApp(t);
  const pending=record([transfer()]);
  const settled=record([transfer({settled:true,settlement_method:'cash'})]);
  app.queue(todayResponse(app,pending),loginResponse,todayResponse(app,pending),
    {method:'POST',route:cashRoute,body:{settlement_status:'settled'}},todayResponse(app,settled));
  await app.run('loadToday()');
  assert.match(app.node('todayRecords').innerHTML,/現金/);
  assert.doesNotMatch(app.node('todayRecords').innerHTML,/刪除此筆紀錄/);
  await app.run(settleCash);
  assert.match(app.node('loginTitle').textContent,/解鎖今日結清/);
  await app.run("closeModal()");
  assert.equal(app.requests.length,1);
  await app.run(settleCash);
  await submitLogin(app);
  assert.deepEqual(app.requests.map(r=>r.route),[todayRoute(app),loginRoute,todayRoute(app)]);
  assert.equal(app.node('todaySection').classList.contains('hidden'),false);
  await app.run(settleCash);
  assert.deepEqual(app.requests[3].body,{p_dining_record_id:recordId,p_transfer_index:0,p_settled:true});
  assert.equal(app.requests[3].authorization,'Bearer synthetic-new-token');
  assert.match(app.node('todayRecords').innerHTML,/已結清｜現金/);
  assert.doesNotMatch(app.node('todayRecords').innerHTML,/取消結清|刪除此筆紀錄/);
  await app.run(settleCash);
  assert.equal(app.requests.filter(r=>r.route===cashRoute).length,1);
});

test('expired today settlement reauthenticates without replaying a superseded action',async t=>{
  const app=loadApp(t,{authenticated:true});
  const pending=record([transfer()]);
  const settled=record([transfer({settled:true,settlement_method:'wallet'})]);
  app.queue(todayResponse(app,pending),
    {method:'POST',route:cashRoute,status:401,body:{message:'expired'}},
    loginResponse,todayResponse(app,settled));
  await app.run('loadToday()');
  await app.run(settleCash);
  assert.match(app.node('loginDescription').textContent,/登入已過期/);
  await submitLogin(app);
  assert.match(app.node('todayRecords').innerHTML,/已結清｜A 錢包/);
  await app.run(settleCash);
  assert.equal(app.requests.filter(r=>r.route===cashRoute).length,1);
});

test('today wallet suppresses in-flight clicks and reloads a concurrent cash result',async t=>{
  const app=loadApp(t,{authenticated:true});
  const pending=record([transfer()]);
  const settled=record([transfer({settled:true,settlement_method:'cash'})]);
  let unblock;
  const wait=new Promise(resolve=>{unblock=resolve});
  app.queue(todayResponse(app,pending),
    {method:'POST',route:settleRoute,status:409,body:{message:'already settled'},wait},
    {method:'GET',route:walletsRoute,body:[{person:'A',balance:150}]},
    todayResponse(app,settled));
  await app.run('loadToday()');
  const first=app.run(settleWallet);
  try{
    assert.ok(app.actionButtons.every(b=>b.disabled));
    await app.run(settleWallet);
    assert.equal(app.confirmations.length,1);
    assert.equal(app.requests.filter(r=>r.route===settleRoute).length,1);
  }finally{
    unblock();
    await first;
  }
  assert.match(app.alerts.at(-1),/already settled/);
  assert.match(app.node('todayRecords').innerHTML,/已結清｜現金/);
  assert.equal(app.run('wallets.A'),150);
  await app.run(settleWallet);
  assert.equal(app.requests.filter(r=>r.route===settleRoute).length,1);
});

test('successful today wallet settlement refreshes balance and removes the action',async t=>{
  const app=loadApp(t,{authenticated:true});
  const pending=record([transfer()]);
  const settled=record([transfer({settled:true,settlement_method:'wallet'})]);
  app.queue(todayResponse(app,pending),
    {method:'POST',route:settleRoute,body:{settlement_status:'settled'}},
    {method:'GET',route:walletsRoute,body:[{person:'A',balance:-50},{person:'S',balance:75}]},
    todayResponse(app,settled));
  app.run('wallets={A:150,S:75}');
  await app.run('loadToday()');
  app.run('history=['+JSON.stringify(pending)+']');
  await app.run(settleWallet);
  assert.match(app.confirmations[0],/扣款後餘額：NT\$ -50/);
  assert.equal(app.requests[1].body.p_reference_key,`wallet-settlement:${recordId}:0:A:S:20000:0`);
  assert.deepEqual(app.read('[wallets.A,wallets.S]'),[-50,75]);
  assert.equal(app.run('history[0].transfers[0].settlement_method'),'wallet');
  assert.match(app.node('todayRecords').innerHTML,/已結清｜A 錢包/);
  await app.run(settleWallet);
  assert.equal(app.requests.filter(r=>r.route===settleRoute).length,1);
});
