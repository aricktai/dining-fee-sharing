'use strict';

const { add, auth, owner, assertion, reject, apply, settlement, reversal, select, status,
  transfers, rows, balance, quote, transfer, meal } = require('./wallet.cjs');

add('Idempotency', 'topup and adjustment same-key retry return original transactions', `
  ${auth}
  DO $body$
  DECLARE first_id bigint;
  BEGIN
    SELECT (public.wallet_apply_change('A','topup',150,'first','top')).id INTO first_id;
    PERFORM dining_test.ok((public.wallet_apply_change('A','topup',150,'first','top')).id=first_id, 'topup replays');
    SELECT (public.wallet_apply_change('A','adjustment',-50,'correction','adj')).id INTO first_id;
    PERFORM dining_test.ok((public.wallet_apply_change('A','adjustment',-50,'correction','adj')).id=first_id, 'adjustment replays');
  END $body$;
  ${assertion(`${balance('A')}=100 AND ${rows}=2`,'single transaction per operation')}
`);

for (const [name, duplicate] of [
  ['member', apply('P','topup',150,null,'original')],
  ['amount', apply('A','topup',151,null,'original')],
  ['operation type', apply('A','adjustment',150,'valid note','original')],
]) {
  add('Idempotency', 'wallet change rejects reference collision by ' + name, `
    ${auth}
    ${select(apply('A','topup',150,null,'original'))}
    ${reject(select(duplicate),'P0001','reference key conflict')}
    ${assertion(`${rows}=1 AND ${balance('A')}=150 AND ${balance('P')}=0`,'no duplicate')}
  `);
}

add('Idempotency', 'same settlement and reversal reference each replay once', `
  ${auth}
  ${meal(10)}
  ${select(settlement(10,0,'debit'))}
  ${assertion(settlement(10,0,'debit') + "@>'{\"already_processed\":true}'", 'settlement replay')}
  ${select(reversal(10,0,'refund'))}
  ${assertion(reversal(10,0,'refund') + "@>'{\"already_processed\":true}'", 'reversal replay')}
  ${reject(select(reversal(10,0,'refund2')),'P0001','not wallet-settled')}
  ${assertion(`${balance('A')}=0 AND ${rows}=2 AND ${status(10)}='unsettled'`,'single debit and refund')}
`);

const collisions = [
  ['settlement key from another record', settlement(11,0,'debit')],
  ['settlement key from another transfer index', settlement(10,1,'debit')],
  ['settlement key from a topup', settlement(11,0,'top')],
  ['reversal key from a settlement', reversal(10,0,'debit')],
  ['settlement key from a reversal', settlement(11,0,'refund'), true],
  ['reversal key from another record', reversal(11,0,'refund'), true],
  ['reversal key from another transfer index', reversal(10,1,'refund'), true],
];
for (const [name, expression, refunded] of collisions) {
  add('Idempotency', name + ' must be rejected', `
    ${auth}
    ${meal(10,[transfer(),transfer(20,{from:'E'})])}
    ${meal(11)}
    ${select(apply('A','topup',150,null,'top'))}
    ${select(settlement(10,0,'debit'))}
    ${refunded ? select(reversal(10,0,'refund')) : ''}
    DO $body$
    DECLARE before jsonb := dining_test.snapshot(10);
      other jsonb := dining_test.snapshot(11);
    BEGIN
      PERFORM dining_test.reject(${quote(select(expression))},'P0001','reference key conflict');
      PERFORM dining_test.ok(dining_test.snapshot(10)=before AND dining_test.snapshot(11)=other,'both records and accounting unchanged');
    END $body$;
    ${assertion(`${rows}=${refunded?3:2} AND ${balance('A')}=${refunded?150:-50}`,'no accounting changes')}
  `);
}

for (const [name, fault, expression, error, settled] of [
  ['ledger insert error after balance update', 'ledger', apply('A','topup',150,null,'fault:ledger'),'DT002'],
  ['dining update error after debit and ledger insert', 'settlement update', settlement(10,0,'fault:settlement update'),'DT002'],
  ['dining update error after refund and reversal ledger insert', 'reversal update', reversal(10,0,'fault:reversal update'),'DT002',true],
  ['index collision after update must roll back', 'unique collision', settlement(10,0,'fault:unique'),'23505'],
  ['settlement debit overflow preserves wallet and record', '', settlement(10,0,'fault:overflow'),'22003'],
]) {
  const setup = settled ? select(settlement(10,0,'first'))
    : error==='22003' ? select(apply('A','adjustment','-999999999999.99','boundary','first'))
    : error==='23505' ? select(apply('P','topup',1,null,'reserved-reference')) : '';
  add('Atomicity / Rollback', name, `
    ${auth}
    ${meal(10)}
    ${setup}
    SET LOCAL dining_test.fault=${quote(fault)};
    DO $body$
    DECLARE before jsonb := dining_test.snapshot(10);
    BEGIN
      PERFORM dining_test.reject(${quote(select(expression))},${quote(error)},${error==='DT002' ? "'injected'" : 'NULL'});
      PERFORM dining_test.ok(dining_test.snapshot(10)=before, 'wallet, ledger and dining row after failed RPC must match snapshot');
    END $body$;
  `);
}

const signatures = [
  'public.wallet_apply_change(text,text,numeric,text,text)',
  'public.settle_transfer_with_wallet(bigint,integer,text)',
  'public.reverse_wallet_settlement(bigint,integer,text)',
  'public.set_transfer_cash(bigint,integer,boolean,text)',
];
const calls = [apply('A','topup',10,null,'perm'), settlement(10,0,'perm'), reversal(10,0,'perm'),
  'public.set_transfer_cash(10,0,true,NULL)'];
add('RLS / Grants', 'SECURITY DEFINER search_path and EXECUTE grants are limited', signatures.map(signature => `
  ${assertion(`(SELECT prosecdef AND proconfig @> ARRAY['search_path=pg_catalog, pg_temp'] FROM pg_proc WHERE oid=${quote(signature)}::regprocedure)`,'definer/search_path: '+signature)}
  ${assertion(`has_function_privilege('authenticated',${quote(signature)},'EXECUTE')
   AND NOT has_function_privilege('anon',${quote(signature)},'EXECUTE')
   AND NOT has_function_privilege('dining_no_grants',${quote(signature)},'EXECUTE')`,'EXECUTE grants: '+signature)}
`).join('\n'));

const writes = [
  "INSERT INTO public.wallets(person) VALUES ('A')",
  "UPDATE public.wallets SET balance=1 WHERE person='A'",
  "DELETE FROM public.wallets WHERE person='A'",
  "INSERT INTO public.wallet_transactions(person,type,amount,balance_after) VALUES ('A','topup',1,1)",
  "UPDATE public.wallet_transactions SET note='changed'",
  "DELETE FROM public.wallet_transactions",
];
for (const role of ['anon','authenticated','dining_no_grants']) {
  const canRead = role !== 'dining_no_grants';
  add('RLS / Grants', role + ' actual privileges on wallets, immutable ledger and RPC', `
    ${meal(10)}
    ${auth}
    ${select(apply('A','topup',5,null,'seed'))}
    ${owner}
    SET LOCAL ROLE ${role};
    SET LOCAL request.jwt.claim.role=${quote(role)};
    ${canRead
      ? assertion("(SELECT count(*) FROM public.wallets)=5", 'summary is readable')
      : reject('SELECT * FROM public.wallets','42501')}
    ${role==='authenticated'
      ? assertion(rows+'=1', 'history is readable')
      : reject('SELECT * FROM public.wallet_transactions','42501')}
    ${writes.map(statement => reject(statement,'42501')).join('\n')}
    ${role==='authenticated'
      ? select(settlement(10,0,'allowed')) + select(reversal(10,0,'allowed-reversal'))
      : calls.map(call => reject(select(call),'42501','permission denied for function')).join('\n')}
  `);
}

for (const claim of ['', 'anon', 'invalid']) {
  add('RLS / Grants', 'function-body auth denies claim ' + JSON.stringify(claim), `
    ${meal(10)}
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claim.role=${quote(claim)};
    ${calls.map(call => reject(select(call),'42501','authentication required')).join('\n')}
  `);
}

add('RLS / Grants', 'documented dining baseline policies for today and authenticated history', `
  INSERT INTO public.dining_records(id,record_date) VALUES (10,current_date-1);
  SET LOCAL ROLE anon;
  ${assertion('(SELECT count(*) FROM public.dining_records)=1','anonymous reads today only')}
  INSERT INTO public.dining_records(id,record_date) VALUES (11,current_date);
  ${reject('INSERT INTO public.dining_records(id,record_date) VALUES (12,current_date-1)','42501')}
  ${reject('DELETE FROM public.dining_records WHERE id=1','42501')}
  ${owner}
  ${auth}
  ${assertion('(SELECT count(*) FROM public.dining_records)=3','authenticated reads across dates')}
  ${reject("UPDATE public.dining_records SET restaurant='synthetic changed' WHERE id=10",'42501')}
  INSERT INTO public.dining_records(id,record_date,restaurant) VALUES (13,current_date-1,'synthetic history');
  DELETE FROM public.dining_records WHERE id=11;
  ${assertion(`(SELECT restaurant FROM public.dining_records WHERE id=13)='synthetic history'
    AND NOT EXISTS (SELECT FROM public.dining_records WHERE id=11)`,'authenticated history insert and delete')}
`);

for (const [name, initial, settleFirst, undoFirst, expectedBalance, typeCount] of [
  ['unsettled meal deletion', transfer(), false, false, 0, 0],
  ['cash-settled meal deletion', transfer(200,{settled:true,settlement_method:'cash'}), false, false, 0, 0],
  ['reversed meal deletion retains audit history', transfer(), true, true, 0, 2],
]) {
  add('Delete / Cash-wallet consistency', name, `
    ${auth}
    ${meal(10,[initial],initial.settled?'settled':'unsettled')}
    ${settleFirst?select(settlement(10,0,'delete-debit')):''}
    ${undoFirst?select(reversal(10,0,'delete-credit')):''}
    DELETE FROM public.dining_records WHERE id=10;
    ${assertion('NOT EXISTS (SELECT FROM public.dining_records WHERE id=10)','record is deleted')}
    ${assertion(`${balance('A')}=${expectedBalance} AND ${rows}=${typeCount}
      AND NOT EXISTS (SELECT FROM public.wallet_transactions WHERE dining_record_id IS NOT NULL)`,'balance and SET NULL ledger behavior')}
    ${settleFirst?reject(select(reversal(10,0,'after-delete')),'P0001','dining record not found'):''}
    ${undoFirst?assertion("EXISTS (SELECT FROM public.wallet_transactions r JOIN public.wallet_transactions s ON r.reverses_transaction_id=s.id WHERE s.reference_key='delete-debit')",'reversal audit link remains'):''}
  `);
}
