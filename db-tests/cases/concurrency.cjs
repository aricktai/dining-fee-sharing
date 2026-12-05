'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { auth, owner, apply, settlement, reversal, select, transfer, meal, quote } = require('./wallet.cjs');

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
  try {
    await holder.send('BEGIN; ' + lockSql);
    started.push(db.query('BEGIN; ' + auth + select(first) + 'COMMIT;', 'dining_first'));
    await awaitLock(db, 'dining_first');
    started.push(db.query('BEGIN; ' + auth + select(second) + 'COMMIT;', 'dining_second'));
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
];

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
        await cash.send(`UPDATE public.dining_records SET transfers=:'stale'::jsonb,
          settlement_status=${quote(cancelCash?'unsettled':'partial')} WHERE id=100; COMMIT;`);
      } finally {
        await cash.end();
      }
      const state = await readState(db);
      verifyLedger(state,-200,[-200]);
      const first = state.meals[100].transfers[0];
      if (first.settlement_method!=='wallet' || first.wallet_transaction_id!==state.ledger[0].id) {
        const reversalResult = await db.query('BEGIN;'+auth+select(reversal(100,0,'recovery'))+'COMMIT;');
        const after = await readState(db);
        assert.equal(after.wallets.A,-200);
        assert.equal(after.ledger.length,1);
        assert.notEqual(reversalResult.code,0,'stale overwrite unexpectedly retained normal recovery');
        assert.match(reversalResult.stderr,/transfer is not wallet-settled/);
        assert.fail(`stale PATCH left balance=-200 and debit but transfer method=${first.settlement_method}, status=${state.meals[100].status}; reversal rejected`);
      }
      return 'wallet metadata preserved';
    },
  });
}

module.exports = { scenarios };
