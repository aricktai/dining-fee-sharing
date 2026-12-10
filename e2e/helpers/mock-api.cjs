'use strict';

const { createData, now, today, syntheticPassword, token } = require('../fixtures/data.cjs');
const { mockConfig } = require('./server.cjs');

const recordsPath = '/rest/v1/dining_records';
const walletsPath = '/rest/v1/wallets';
const transactionsPath = '/rest/v1/wallet_transactions';
const favoritesPath = '/rest/v1/dining_shared_favorites?select=name&order=name.asc';
const authPath = '/auth/v1/token';
const rpcPath = '/rest/v1/rpc/';
const overpass = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const success = (json) => ({ json });
const noContent = { status: 204 };
const denied = { status: 401, json: { message: 'Synthetic session expired' } };
const missing = { status: 404, json: { message: 'Synthetic record missing' } };

function createMockApi() {
  const data = createData();
  const requests = [];
  const unexpected = [];
  const overrides = [];
  const overpassResponses = [success({ elements: data.elements })];
  let nextRecord = 100;
  let nextTransaction = 1000;
  const favorites = [];
  let favoriteRevision = 0;
  const notes = new Map();

  function walletEntry(person, type, amount, note, fields) {
    const balance = Math.round((data.wallets[person] + amount) * 100) / 100;
    data.wallets[person] = balance;
    const transaction = {
      id: nextTransaction++, person, type, amount, balance_after: balance, note, created_at: now, ...fields,
    };
    data.transactions.unshift(transaction);
    return transaction;
  }

  function walletRequest(name, body) {
    if (name === 'wallet_apply_change') {
      return success(walletEntry(body.p_person, body.p_type, body.p_amount, body.p_note));
    }
    const record = data.records.find(item => item.id === body.p_dining_record_id);
    const transfer = record?.transfers[body.p_transfer_index];
    if (!transfer) return missing;
    if (name === 'set_transfer_cash') {
      const conflict = message => ({ status:409,json:{message} });
      if (transfer.settlement_method === 'wallet') return conflict('wallet settlement must be reversed');
      if (body.p_settled && transfer.settlement_method === 'cash') return success({ already_processed:true });
      if (!body.p_settled && (!transfer.settled ||
          (transfer.settled_at ?? null) !== body.p_expected_settled_at)) return conflict('cash settlement has changed');
      for (const item of record.transfers) {
        if (typeof item.settled !== 'boolean') Object.assign(item,{settled:false,settled_at:null,settlement_method:null});
      }
      Object.assign(transfer, { settled:body.p_settled, settled_at:body.p_settled?now:null,
        settlement_method:body.p_settled?'cash':null });
      const settled = record.transfers.filter(item=>item.settled).length;
      record.settlement_status = settled===record.transfers.length?'settled':settled?'partial':'unsettled';
      return success({ transfers:record.transfers, settlement_status:record.settlement_status });
    }
    if (name === 'settle_transfer_with_wallet') {
      const tx = walletEntry(transfer.from, 'settlement', -transfer.amount, '合成錢包結清');
      Object.assign(transfer, { settled: true, settled_at: now,
        settlement_method: 'wallet', wallet_transaction_id: tx.id, wallet_reference_key: body.p_reference_key });
    } else {
      walletEntry(transfer.from, 'reversal', transfer.amount, '合成取消結清',
        { reverses_transaction_id: transfer.wallet_transaction_id });
      delete transfer.wallet_transaction_id;
      delete transfer.wallet_reference_key;
      Object.assign(transfer, { settled: false, settled_at: null, settlement_method: null,
        wallet_cycle: (transfer.wallet_cycle ?? 0) + 1 });
    }
    return success({ transfers: record.transfers });
  }

  async function respond({ method, url, body, authorization }) {
    const onOverpass = overpass.indexOf(url.href);
    if (onOverpass !== -1 && method === 'POST') return overpassResponses[onOverpass];
    if (url.origin !== mockConfig.SUPABASE_URL) return;
    const endpoint = url.pathname + url.search;
    if (endpoint === authPath + '?grant_type=password' && method === 'POST') {
      return body.email === mockConfig.HISTORY_LOGIN_EMAIL && body.password === syntheticPassword
        ? success({ access_token: token })
        : { status: 400, json: { error_description: '合成密碼錯誤' } };
    }

    const signedIn = authorization === 'Bearer ' + token;
    const routeOverride = overrides.findIndex(item => item.method === method && item.endpoint === endpoint);
    if (routeOverride !== -1) return await overrides.splice(routeOverride, 1)[0].response;

    if (method === 'GET' && endpoint === favoritesPath) {
      return success([...favorites].sort().map(name => ({ name })));
    }
    if (method === 'GET' && endpoint === rpcPath + 'dining_list_favorites') {
      return success({ names: [...favorites], revision: String(favoriteRevision) });
    }
    if (method === 'POST' && endpoint === rpcPath + 'dining_add_favorite') {
      const name = body.p_name.trim().replace(/\s+/g, ' ');
      const existing = favorites.find(item => item.toLowerCase() === name.toLowerCase());
      if (!existing) {
        favorites.push(name);
        favoriteRevision++;
      }
      return success(existing ?? name);
    }
    if (method === 'POST' && [rpcPath + 'dining_rename_favorite', rpcPath + 'dining_delete_favorite'].includes(endpoint)) {
      if (!signedIn) return denied;
      const index = favorites.indexOf(body.p_current);
      if (index < 0) return missing;
      if (endpoint.endsWith('dining_delete_favorite')) {
        favorites.splice(index, 1);
        favoriteRevision++;
        return success(true);
      }
      if (favorites.some((name, i) => i !== index && name.toLowerCase() === body.p_name.toLowerCase())) {
        return { status: 409, json: { message: 'DINING_FAVORITE_DUPLICATE' } };
      }
      favorites[index] = body.p_name;
      favoriteRevision++;
      return success(body.p_name);
    }
    if (method === 'POST' && endpoint === rpcPath + 'dining_move_favorite') {
      if (!signedIn) return denied;
      if (body.p_expected_revision !== String(favoriteRevision))
        return { status: 409, json: { message: 'DINING_FAVORITE_STALE' } };
      const index = favorites.indexOf(body.p_current);
      const other = index + body.p_direction;
      if (index < 0 || other < 0 || other >= favorites.length) return missing;
      [favorites[index], favorites[other]] = [favorites[other], favorites[index]];
      favoriteRevision++;
      return success(true);
    }

    if (method === 'GET' && endpoint === walletsPath + '?select=person,balance,updated_at&order=person') {
      return success(Object.entries(data.wallets).map(([person, balance]) => ({ person, balance })));
    }
    if (method === 'GET' && endpoint === recordsPath + '?record_date=eq.' + today +
      '&select=*&order=meal_time.desc,created_at.desc') {
      return success(data.records.filter(record => record.record_date === today).slice().reverse());
    }
    const historyPage = endpoint.match(/^\/rest\/v1\/dining_records\?select=\*&order=id\.desc&limit=200(?:&id=lt\.(\d+))?$/);
    if (method === 'GET' && historyPage) {
      const cursor = historyPage[1] ? Number(historyPage[1]) : Infinity;
      return signedIn ? success(data.records.filter(row=>row.id<cursor).sort((a,b)=>b.id-a.id).slice(0,3)) : denied;
    }
    const noteId = endpoint.match(/^\/rest\/v1\/dining_history_notes\?select=note&record_id=eq\.(\d+)$/);
    if (method === 'GET' && noteId) {
      const note = notes.get(Number(noteId[1]));
      return signedIn ? success(note?[{note}]:[]) : denied;
    }
    if (method === 'POST' && endpoint === rpcPath + 'dining_edit_history') {
      if (!signedIn) return denied;
      const record = data.records.find(item=>item.id===body.p_id);
      if (!record || record.history_revision!==body.p_revision) return { status:409, json:{message:'DINING_HISTORY_STALE'} };
      if (body.p_finance && !record.history_finance_open) return { status:409, json:{message:'DINING_HISTORY_FINANCE_LOCKED'} };
      // Contract fixture; the actual calculations and write guards run in PostgreSQL integration tests.
      const preview = { transfers:['A','E'].map((from,i)=>({
        from,to:'S',amount:i===0?34:33,settled:false,settled_at:null,settlement_method:null,
      })) };
      if (body.p_preview) return success(preview);
      record.restaurant=body.p_restaurant;
      notes.set(record.id,body.p_note);
      record.history_revision++;
      if (body.p_finance) {
        record.total=body.p_finance.total;
        record.transfers=body.p_confirmed_transfers;
        record.settlement_revision++;
      }
      return success({saved:true});
    }
    if (method === 'GET' && new RegExp('^' + transactionsPath +
      '\\?person=eq\\.[ASEJP]&select=\\*&order=created_at\\.desc,id\\.desc&limit=50$').test(endpoint)) {
      const person = url.searchParams.get('person').slice(3);
      return signedIn ? success(data.transactions.filter(row => row.person === person).slice(0, 50)) : denied;
    }
    if (method === 'POST' && endpoint === recordsPath) {
      if (!signedIn && body.record_date !== today) return denied;
      data.records.push({ id: nextRecord++, ...body });
      return { status: 201 };
    }
    if (method === 'DELETE' &&
      new RegExp('^' + recordsPath + '\\?id=eq\\.\\d+$').test(endpoint)) {
      if (!signedIn) return denied;
      const record = data.records.findIndex(row => row.id === Number(url.searchParams.get('id').slice(3)));
      if (record === -1) return missing;
      if (data.records[record].transfers.some(t=>t.settlement_method==='wallet')) {
        return {status:400,json:{message:'dining_wallet_delete_blocked'}};
      }
      data.records.splice(record, 1);
      return noContent;
    }
    if (method === 'POST' && ['wallet_apply_change', 'settle_transfer_with_wallet', 'reverse_wallet_settlement', 'set_transfer_cash',
      'dining_wallet_at_revision','dining_cash_at_revision']
      .some(name => endpoint === rpcPath + name)) {
      if (!signedIn) return denied;
      const name = endpoint.slice(rpcPath.length);
      if(name==='wallet_apply_change')return walletRequest(name,body);
      const row=data.records.find(item=>item.id===body.p_dining_record_id);
      if(row&&(row.settlement_revision??0)!==(body.p_revision??0)){
        return {status:409,json:{message:'DINING_SETTLEMENT_STALE'}};
      }
      const core=name==='dining_cash_at_revision'?'set_transfer_cash':name==='dining_wallet_at_revision'?
        (body.p_reverse?'reverse_wallet_settlement':'settle_transfer_with_wallet'):name;
      return walletRequest(core,body);
    }
  }

  return {
    data, requests, unexpected, respond,
    override: (method, endpoint, response) => overrides.push({ method, endpoint, response }),
    overpass: (...responses) => overpassResponses.splice(0, overpassResponses.length, ...responses),
    overpassRequests: () => requests.filter(({ url }) => overpass.includes(url.href)),
    on: (method, path) => requests.filter(request => request.method === method && request.url.pathname === path),
  };
}

module.exports = { createMockApi, recordsPath, walletsPath, transactionsPath, favoritesPath, authPath, rpcPath, overpass, denied, success };
