'use strict';

const historyRoute = '/rest/v1/dining_records?select=*&order=id.desc&limit=200';
function historyResponses(...items) {
  const rows = items.sort((a,b)=>b.id-a.id);
  return [{ method:'GET',route:historyRoute,body:rows },
    ...(rows.length?[{method:'GET',route:historyRoute+'&id=lt.'+rows.at(-1).id,body:[]}]:[])];
}
const walletsRoute = '/rest/v1/wallets?select=person,balance,updated_at&order=person';
const settleRoute = '/rest/v1/rpc/settle_transfer_with_wallet';
const reversalRoute = '/rest/v1/rpc/reverse_wallet_settlement';
const changeRoute = '/rest/v1/rpc/wallet_apply_change';
const recordId = 101;
const timestamp = '2026-01-02T03:04:05.000Z';

function transfer(fields = {}) {
  return {
    from: 'A', to: 'S', amount: 200, settled: false, settled_at: null, settlement_method: null,
    ...fields,
  };
}

function record(transfers, fields = {}) {
  return {
    id: recordId, restaurant: 'Synthetic café', record_date: '2026-01-02', participants: ['A', 'S'],
    total: 400, split_mode: 'average', pay_mode: 'single', transfers, ...fields,
  };
}

function todayRoute(app) {
  return '/rest/v1/dining_records?record_date=eq.' + app.run('todayStr()') +
    '&select=*&order=meal_time.desc,created_at.desc';
}

module.exports = {
  historyRoute, walletsRoute, settleRoute, reversalRoute, changeRoute, recordId, timestamp,
  transfer, record, todayRoute, historyResponses,
};
