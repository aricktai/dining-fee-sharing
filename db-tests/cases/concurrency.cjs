'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { auth, owner, apply, settlement, reversal, select, transfer, meal, quote } = require('./wallet.cjs');
const { cash, remove } = require('./hardening.cjs');

async function until(check, reason, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!(await check())) {
    assert.ok(Date.now() < deadline, reason);
    await delay(40);
  }
}

function session(db, name) {
  const child = db.processFor(name);
  let output = '', errors = '', done = false;
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
  child.stdin.on('error', () => {});
  const completion = new Promise(resolve => {
    child.on('error', error => { done = true; resolve({ code: 1, output, errors: error.message }); });
    child.on('close', code => { done = true; resolve({ code, output, errors }); });
  });
  return {
    async send(sql) {
      const token = 'dining_step_' + Math.random().toString(36).slice(2);
      child.stdin.write(sql + '\n\\echo ' + token + '\n');
      await until(() => {
        assert.ok(!done, 'psql session exited: ' + errors);
        return output.split(/\r?\n/).includes(token);
      }, 'Timed out waiting for psql session ' + name);
    },
    async end(sql = 'ROLLBACK;') {
      if (!done) child.stdin.end(sql + '\n');
      return completion;
    },
  };
}

async function awaitLock(db, name) {
  await until(async () => (await db.run(`SELECT count(*) FROM pg_stat_activity
    WHERE application_name=${quote(name)} AND wait_event_type='Lock'
      AND cardinality(pg_blocking_pids(pid))>0;`)) === '1', 'No lock overlap for ' + name);
}

async function overlap(db, lockSql, first, second) {
  const holder = session(db, 'dining_holder');
  const started = [];
  const statement = operation => typeof operation==='string' ? select(operation) : operation.sql;
  try {
    await holder.send('BEGIN; ' + lockSql);
    started.push(db.query('BEGIN; ' + auth + statement(first) + 'COMMIT;', 'dining_first'));
    await awaitLock(db, 'dining_first');
    started.push(db.query('BEGIN; ' + auth + statement(second) + 'COMMIT;', 'dining_second'));
    await awaitLock(db, 'dining_second');
  } finally {
    const result = await holder.end();
    await Promise.allSettled(started);
    assert.equal(result.code, 0, result.errors);
  }
  return Promise.all(started);
}

async function resetFixtures(db) {
  // Only test-owned fixture rows in the already marker-verified disposable DB.
  await db.run(`
    DELETE FROM public.wallet_transactions WHERE reverses_transaction_id IS NOT NULL;
    DELETE FROM public.wallet_transactions;
    UPDATE public.dining_records SET transfers='[]',settlement_status='not_required' WHERE id>=100;
    DELETE FROM public.dining_records WHERE id>=100;
    UPDATE public.wallets SET balance=0;`);
}

async function setup(db, sql) {
  await db.run('BEGIN;' + auth + sql + 'COMMIT;');
}

async function readState(db) {
  return JSON.parse(await db.run(`
    SELECT jsonb_build_object(
      'wallets',(SELECT jsonb_object_agg(person,balance) FROM public.wallets),
      'meals',(SELECT coalesce(jsonb_object_agg(id, jsonb_build_object('status',settlement_status,'transfers',transfers)), '{}')
               FROM public.dining_records WHERE id>=100),
      'ledger',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.wallet_transactions t)
    )::text;`));
}

function verifyLedger(state, expectedBalance, amounts) {
  assert.equal(state.wallets.A, expectedBalance, 'payer balance');
  assert.equal(state.wallets.S, 0, 'receiver wallet must stay unchanged');
  assert.deepEqual(state.ledger.map(row => row.amount).sort((a, b) => a-b), [...amounts].sort((a, b) => a-b));
  let cumulative = 0;
  for (const row of state.ledger) {
    cumulative = Math.round((cumulative+row.amount)*100)/100;
    assert.equal(row.person, 'A');
    assert.equal(row.balance_after, cumulative);
    assert.ok(row.reference_key);
    if (row.type === 'settlement') {
      const meal = state.meals[row.dining_record_id];
      assert.ok(meal);
      assert.equal(row.transfer_from,'A');
      assert.equal(row.transfer_to,'S');
      assert.equal(row.transfer_index,0);
      assert.equal(meal.transfers[0].amount,-row.amount);
    }
    if (row.type === 'reversal') {
      const original = state.ledger.find(entry => entry.id===row.reverses_transaction_id);
      assert.equal(original?.type,'settlement');
      assert.equal(row.dining_record_id,original.dining_record_id);
      assert.equal(row.transfer_index,original.transfer_index);
      assert.equal(row.amount,-original.amount);
    }
  }
}

function verifyTransfer(state, id, expectedSettled) {
  const current = state.meals[id];
  assert.equal(current.status, expectedSettled ? 'settled' : 'unsettled');
  const transfer = current.transfers[0];
  assert.equal(transfer.settled, expectedSettled);
  assert.equal(transfer.settlement_method, expectedSettled ? 'wallet' : null);
  if (expectedSettled) {
    const ledger = state.ledger.find(row => row.id===transfer.wallet_transaction_id);
    assert.equal(ledger?.reference_key,transfer.wallet_reference_key);
    assert.equal(ledger?.dining_record_id,id);
  } else {
    assert.equal(transfer.settled_at,null);
    assert.equal(transfer.wallet_transaction_id,undefined);
    assert.equal(transfer.wallet_cycle,1);
  }
}

function outcomes(results, allowedConflict, successes) {
  assert.ok(results.every(result=>result.code===0 || (allowedConflict && allowedConflict.test(result.stderr))),
    results.map(result=>result.stderr).join(' | '));
  const passed = results.filter(result=>result.code===0).length;
  assert.ok(successes.includes(passed), 'Unexpected successful RPC count: '+passed);
  return results.map(result=>result.code===0?'success':result.stderr.match(allowedConflict)?.[0]).join(', ');
}

const walletLock = "SELECT balance FROM public.wallets WHERE person='A' FOR UPDATE;";
const diningLock = "SELECT id FROM public.dining_records WHERE id=100 FOR UPDATE;";
const pair = (name, seed, lock, operation1, operation2, verify) => ({
  group: 'Concurrency', name,
  async execute(db) {
    await resetFixtures(db);
    if (seed) await setup(db,seed);
    const result = await overlap(db,lock,operation1,operation2);
    return verify(await readState(db),result);
  },
});

const scenarios = [
  pair('overlapping distinct topups serialize without lost update', '', walletLock,
    apply('A','topup','10.25',null,'one'), apply('A','topup','19.75',null,'two'), (state,result)=>{
      verifyLedger(state,30,[10.25,19.75]);
      return outcomes(result,null,[2]);
    }),
  pair('overlapping same-key topup succeeds twice with one ledger row', '', walletLock,
    apply('A','topup',10,null,'same'), apply('A','topup',10,null,'same'), (state,result)=>{
      verifyLedger(state,10,[10]);
      const output = outcomes(result,null,[2]);
      assert.equal(result[0].stdout,result[1].stdout);
      return output;
    }),
  ...['same','different'].map(mode=>pair('overlapping '+mode+'-key settlements debit exactly once',
    meal(100),diningLock,settlement(100,0,'first'),settlement(100,0,mode==='same'?'first':'second'),
    (state,result)=>{
      verifyLedger(state,-200,[-200]);
      verifyTransfer(state,100,true);
      return outcomes(result,/transfer is already settled/,mode==='same'?[1,2]:[1]);
    })),
  pair('overlapping different records charge the same wallet without lost update',
    meal(100,[transfer(200)])+meal(101,[transfer(10.25)]),walletLock,settlement(100,0,'a'),settlement(101,0,'b'),
    (state,result)=>{
      verifyLedger(state,-210.25,[-200,-10.25]);
      verifyTransfer(state,100,true);
      verifyTransfer(state,101,true);
      return outcomes(result,null,[2]);
    }),
  ...['same','different'].map(mode=>pair('overlapping '+mode+'-key reversals refund exactly once',
    meal(100)+select(settlement(100,0,'debit')),diningLock,reversal(100,0,'first'),
    reversal(100,0,mode==='same'?'first':'second'),(state,result)=>{
      verifyLedger(state,0,[-200,200]);
      verifyTransfer(state,100,false);
      return outcomes(result,/transfer is not wallet-settled/,mode==='same'?[1,2]:[1]);
    })),
  pair('overlapping reversal then settlement preserves the next cycle',
    meal(100)+select(settlement(100,0,'debit')),diningLock,reversal(100,0,'refund'),settlement(100,0,'next-cycle'),
    (state,result)=>{
      const successful = result.filter(item=>item.code===0).length;
      verifyLedger(state,successful===2?-200:0,successful===2?[-200,200,-200]:[-200,200]);
      verifyTransfer(state,100,successful===2);
      assert.equal(state.meals[100].transfers[0].wallet_cycle,1);
      return outcomes(result,/transfer is already settled/,[1,2]);
    }),
  pair('cash and wallet compete on same transfer; only the winner changes state',
    meal(100),diningLock,cash(100,0,true),settlement(100,0,'wallet'),(state,result)=>{
      const walletWon = result[1].code===0;
      verifyLedger(state,walletWon?-200:0,walletWon?[-200]:[]);
      assert.equal(state.meals[100].status,'settled');
      assert.equal(state.meals[100].transfers[0].settlement_method,walletWon?'wallet':'cash');
      return outcomes(result,/already settled|must be reversed/,[1]);
    }),
  ...[true,false].map(settled=>pair(
    settled?'concurrent cash and wallet settle distinct transfers':'cash cancellation preserves concurrent wallet settlement',
    meal(100,[transfer(),transfer(25,{from:'E',settled:!settled,settlement_method:settled?null:'cash'})],
      settled?'unsettled':'partial'),diningLock,settlement(100,0,'wallet'),cash(100,1,settled),(state,result)=>{
      verifyLedger(state,-200,[-200]);
      assert.equal(state.meals[100].status,settled?'settled':'partial');
      assert.equal(state.meals[100].transfers[0].wallet_transaction_id,state.ledger[0].id);
      assert.equal(state.meals[100].transfers[1].settlement_method,settled?'cash':null);
      return outcomes(result,null,[2]);
    })),
  ...[true,false].map(walletFirst=>pair(
    walletFirst?'wallet settlement queued before legacy delete':'legacy delete queued before wallet settlement',meal(100),diningLock,
    ...(walletFirst?[settlement(100,0,'wallet'),{sql:remove(100)}]:[{sql:remove(100)},settlement(100,0,'wallet')]),
    (state,result)=>{
      const walletWon = !!state.meals[100];
      verifyLedger(state,walletWon?-200:0,walletWon?[-200]:[]);
      if (walletWon) verifyTransfer(state,100,true);
      return outcomes(result,/dining record not found|dining_wallet_delete_blocked/,[1]);
    })),
  pair('wallet reversal and delete share the same meal lock',
    meal(100)+select(settlement(100,0,'wallet')),diningLock,reversal(100,0,'refund'),{sql:remove(100)},(state,result)=>{
      assert.equal(result[0].code,0,result[0].stderr);
      assert.equal(state.wallets.A,0);
      assert.deepEqual(state.ledger.map(t=>t.amount),[-200,200]);
      assert.equal(state.ledger[1].reverses_transaction_id,state.ledger[0].id);
      assert.deepEqual(state.ledger.map(t=>t.operation_record_id),[100,100],
        'both original dining IDs remain after the foreign key clears');
      if (state.meals[100]) verifyTransfer(state,100,false);
      else assert.ok(state.ledger.every(t=>t.dining_record_id===null));
      return outcomes(result,/dining_wallet_delete_blocked/,[1,2]);
    }),
  pair('legacy PATCH queued against the same row as wallet RPC cannot overwrite it',
    meal(100),diningLock,settlement(100,0,'wallet'),
    {sql:"UPDATE public.dining_records SET transfers='[]',settlement_status='not_required' WHERE id=100;"},(state,result)=>{
      assert.equal(result[0].code,0,result[0].stderr);
      verifyLedger(state,-200,[-200]);
      verifyTransfer(state,100,true);
      return outcomes(result,/use settlement RPC/,[1]);
    }),
];

// Test the trigger under the former client ACL as defense in depth. The
// normal-grant tests independently assert that production denies PATCH earlier.
const legacyOverlap = scenarios.at(-1);
const executeLegacyOverlap = legacyOverlap.execute;
legacyOverlap.execute = async database => {
  await database.run('GRANT UPDATE ON public.dining_records TO authenticated;');
  try {
    return await executeLegacyOverlap(database);
  } finally {
    await database.run('REVOKE UPDATE ON public.dining_records FROM authenticated;');
  }
};

for (const [name, index, cancelCash] of [
  ['same-transfer stale cash settlement must preserve wallet metadata',0,false],
  ['different-transfer stale cash settlement must preserve wallet metadata',1,false],
  ['stale cash cancellation must preserve another transfer wallet debit',1,true],
]) {
  scenarios.push({
    group: 'Delete / Cash-wallet consistency', name,
    async execute(db) {
      await resetFixtures(db);
      const other = transfer(25,{from:'E',settled:cancelCash,settlement_method:cancelCash?'cash':null});
      await setup(db,meal(100,[transfer(),other],cancelCash?'partial':'unsettled'));
      const cash = session(db,'dining_stale_cash');
      const cashState = cancelCash ? { settled:false, settled_at:null, settlement_method:null }
        : { settled:true, settled_at:'2026-01-01T00:00:00Z', settlement_method:'cash' };
      try {
        // Same database, separate connection and a pre-debit JSON snapshot
        // retained in psql variables, just as the current REST PATCH does.
        await cash.send(`BEGIN; ${auth}
          SELECT jsonb_set(transfers,'{${index}}',transfers->${index} || ${quote(JSON.stringify(cashState))}::jsonb)::text AS stale
          FROM public.dining_records WHERE id=100
          \\gset`);
        await setup(db,select(settlement(100,0,'wallet-debit')));
        const before = await readState(db);
        await cash.send(`SELECT dining_test.reject(format(
          'UPDATE public.dining_records SET transfers=%L::jsonb, settlement_status=%L WHERE id=100',
          :'stale',${quote(cancelCash?'unsettled':'partial')}),'42501','permission denied'); COMMIT;`);
        assert.deepEqual(await readState(db),before,'rejected legacy PATCH changes nothing');
      } finally {
        await cash.end();
      }
      const state = await readState(db);
      verifyLedger(state,-200,[-200]);
      const first = state.meals[100].transfers[0];
      assert.equal(first.settlement_method,'wallet');
      assert.equal(first.wallet_transaction_id,state.ledger[0].id);
      await setup(db,select(reversal(100,0,'recovery')));
      verifyLedger(await readState(db),0,[-200,200]);
      return 'legacy PATCH rejected; wallet metadata, balance and reversal verified';
    },
  });
}

scenarios.push({
  group: 'Shared favorites',
  name: 'concurrent equivalent public names insert once and cost one addition',
  async execute(db) {
    const first = { sql: "SET LOCAL ROLE anon; SELECT public.dining_add_favorite('Cafe');" };
    const second = { sql: "SET LOCAL ROLE anon; SELECT public.dining_add_favorite('  cafe ');" };
    const results = await overlap(db, 'SELECT * FROM public.dining_favorite_add_budget FOR UPDATE;', first, second);
    for (const result of results) assert.equal(result.code,0,result.stderr || result.errors);
    assert.equal(await db.run('SELECT count(*) FROM public.dining_shared_favorites;'), '1');
    assert.equal(await db.run('SELECT used FROM public.dining_favorite_add_budget;'), '1');
    return 'two overlapping callers, one stored name';
  },
});

scenarios.push({
  group: 'Shared favorites',
  name: 'overlapping moves from the same revision allow just one swap',
  async execute(db) {
    await db.run(`DELETE FROM public.dining_shared_favorites;
      UPDATE public.dining_favorite_add_budget SET used=0 WHERE singleton;
      SELECT public.dining_add_favorite('First');
      SELECT public.dining_add_favorite('Alpha');
      SELECT public.dining_add_favorite('Beta');`);
    const before = JSON.parse(await db.run('SELECT public.dining_list_favorites();'));
    const [first,second] = await overlap(db, 'SELECT * FROM public.dining_favorite_add_budget FOR UPDATE;',
      "public.dining_move_favorite('Alpha',-1,"+quote(before.revision)+")",
      "public.dining_move_favorite('Beta',-1,"+quote(before.revision)+")");
    assert.equal(first.code,0,first.stderr);
    assert.notEqual(second.code,0);
    assert.match(second.stderr || second.errors,/DINING_FAVORITE_STALE/);
    const after = JSON.parse(await db.run('SELECT public.dining_list_favorites();'));
    assert.deepEqual(after.names,['Alpha','First','Beta']);
    assert.equal(BigInt(after.revision),BigInt(before.revision)+1n);
    return 'one successful swap; the stale caller must reload';
  },
});

const historyRaceTerms = quote(JSON.stringify({
  participants:['A','S'],total:80,side_dish_total:0,split_mode:'average',pay_mode:'single',payer:'S',
}));
const historyRaceEdit = id => {
  const operation = 'public.dining_edit_history('+id+',0,\'Race edit\',\'\','+historyRaceTerms;
  return operation+",false,("+operation+",true)->'transfers'))";
};
for(const [name, id, operations, error, revision] of [
  ['financial edit wins and stale cash cannot settle its newer terms',160,
    [historyRaceEdit(160),cash(160,0,true)],'DINING_SETTLEMENT_STALE','1'],
  ['wallet settlement wins and denies a concurrent financial edit',161,
    [settlement(161,0,'history-race-debit'),historyRaceEdit(161)],'DINING_HISTORY_FINANCE_LOCKED','0'],
]) {
  scenarios.push({
    group:'History edit',name,
    async execute(db){
      await resetFixtures(db);
      // Insert tracked data using the same legacy fields the frontend sends.
      await db.run('INSERT INTO public.dining_records(id,restaurant,transfers,settlement_status) VALUES ('+
        id+",'Race original',"+quote(JSON.stringify([transfer(20)]))+",'unsettled');");
      const [first,second]=await overlap(db,'SELECT id FROM public.dining_records WHERE id='+id+' FOR UPDATE;',...operations);
      assert.equal(first.code,0,first.stderr);
      assert.notEqual(second.code,0);
      assert.ok(second.stderr.includes(error),second.stderr);
      assert.equal(await db.run('SELECT settlement_revision FROM public.dining_records WHERE id='+id+';'),revision);
      const count=await db.run('SELECT count(*) FROM public.wallet_transactions;');
      assert.equal(count,revision==='1'?'0':'1');
      return 'row lock serializes the two attempts';
    },
  });
}

scenarios.push({
  group:'History edit',
  name:'delete wins and the queued text edit cannot recreate the meal or write a note',
  async execute(db){
    await resetFixtures(db);
    await db.run("INSERT INTO public.dining_records(id,restaurant,transfers,settlement_status) VALUES(162,'Race original','[]','not_required');");
    const [deleted,edited]=await overlap(db,'SELECT id FROM public.dining_records WHERE id=162 FOR UPDATE;',
      {sql:'DELETE FROM public.dining_records WHERE id=162;'},
      "public.dining_edit_history(162,0,'Race edit','No orphan')");
    assert.equal(deleted.code,0,deleted.stderr);
    assert.notEqual(edited.code,0);
    assert.ok(edited.stderr.includes('DINING_HISTORY_STALE'),edited.stderr);
    assert.equal(await db.run('SELECT count(*) FROM public.dining_records WHERE id=162;'),'0');
    assert.equal(await db.run('SELECT count(*) FROM public.dining_history_notes WHERE record_id=162;'),'0');
    return 'record deletion and edit are serialized';
  },
});

module.exports = { scenarios, resetFixtures };
