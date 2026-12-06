'use strict';

const memberSubject = '00000000-0000-4000-8000-000000000001';
const auth = "SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.role = 'authenticated'; " +
  "SET LOCAL request.jwt.claim.sub = '"+memberSubject+"'; SET LOCAL request.jwt.claim.is_anonymous = 'false';";
const owner = 'RESET ROLE;';
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const assertion = (predicate, message) => 'SELECT dining_test.ok(' + predicate + ', ' + quote(message) + ');';
const reject = (sql, state, message) => 'SELECT dining_test.reject(' +
  [quote(sql), state ? quote(state) : 'NULL', message ? quote(message) : 'NULL'].join(', ') + ');';
const top = (member, type, amount, note, key) => `public.wallet_apply_change(${member},${type},${amount},${note},${key})`;
const apply = (member, type, amount, note, key) =>
  top(quote(member), quote(type), amount, note === null ? 'NULL' : quote(note), quote(key));
const settlement = (id, index, key) => `public.settle_transfer_with_wallet(${id},${index},${quote(key)})`;
const reversal = (id, index, key) => `public.reverse_wallet_settlement(${id},${index},${quote(key)})`;
const select = expression => 'SELECT ' + expression + ';';
const status = id => `(SELECT settlement_status FROM public.dining_records WHERE id=${id})`;
const transfers = id => `(SELECT transfers FROM public.dining_records WHERE id=${id})`;
const rows = "(SELECT count(*) FROM public.wallet_transactions)";
const balance = person => `dining_test.balance('${person}')`;

function transfer(amount = 200, fields = {}) {
  return { from: 'A', to: 'S', amount, settled: false, settled_at: null, settlement_method: null, ...fields };
}

function meal(id, entries = [transfer()], state = 'unsettled') {
  return `SELECT dining_test.seed_meal(${id},${quote(JSON.stringify(entries))},${quote(state)});`;
}

const cases = [];
function add(group, name, body, characterization = false) {
  cases.push({ group, name, body, characterization });
}

add('RLS / Grants', 'NULL auth.role must deny each authenticated SQL caller', `
  ${meal(11)}
  ${meal(12,[transfer(20,{settled:true,settlement_method:'wallet'})],'settled')}
  UPDATE public.wallets SET balance=-20 WHERE person='A';
  WITH debit AS (
    INSERT INTO public.wallet_transactions(person,type,amount,balance_after,dining_record_id,transfer_index,transfer_from,transfer_to)
      VALUES ('A','settlement',-20,-20,12,0,'A','S') RETURNING id
  )
  UPDATE public.dining_records SET transfers=jsonb_set(transfers,'{0,wallet_transaction_id}',to_jsonb(debit.id))
  FROM debit WHERE dining_records.id=12;
  SET LOCAL ROLE authenticated;
  ${assertion('auth.role() IS NULL', 'fresh session must have an absent claim')}
  DO $body$
  DECLARE operation text; failures text[] := ARRAY[]::text[];
  BEGIN
    FOREACH operation IN ARRAY ARRAY[
      'SELECT public.wallet_apply_change(''A'',''topup'',12,NULL,''null-auth-top'')',
      'SELECT public.settle_transfer_with_wallet(11,0,''null-auth-settle'')',
      'SELECT public.reverse_wallet_settlement(12,0,''null-auth-reverse'')'
    ] LOOP
      BEGIN
        EXECUTE operation;
        failures := array_append(failures,'accepted: ' || operation);
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      WHEN OTHERS THEN failures := array_append(failures, SQLSTATE || ': ' || SQLERRM);
      END;
    END LOOP;
    PERFORM dining_test.ok(cardinality(failures)=0, array_to_string(failures, '; '));
  END $body$;`);

add('Migration / Schema', 'seed, additive defaults, amount precision, wallet RLS and configured indexes', `
  ${assertion("(SELECT array_agg(person ORDER BY person) FROM public.wallets) = ARRAY['A','E','J','P','S']", 'exactly five members')}
  ${assertion('(SELECT bool_and(balance=0) FROM public.wallets)', 'zero seed')}
  ${assertion(`${status(1)}='unknown' AND (SELECT side_dish_total=0 FROM public.dining_records WHERE id=1)`, 'legacy additive defaults')}
  INSERT INTO public.dining_records(id,transfers,settlement_status) VALUES (10,'[]','not_required');
  ${assertion(`${status(10)}='not_required' AND jsonb_array_length(${transfers(10)})=0`, 'no transfers may be not_required')}
  ${assertion("(SELECT format_type(atttypid,atttypmod) FROM pg_attribute WHERE attrelid='public.wallets'::regclass AND attname='balance')='numeric(14,2)'", 'wallet precision')}
  ${assertion("(SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.wallets'::regclass,'public.wallet_transactions'::regclass))", 'wallet RLS enabled')}
  ${assertion("to_regclass('public.wallet_transactions_person_created_idx') IS NOT NULL AND to_regclass('public.wallet_transactions_record_idx') IS NOT NULL", 'ledger lookup indexes')}
  ${assertion(`(SELECT count(*) FROM pg_policies WHERE schemaname='public' AND cmd='SELECT'
    AND permissive='PERMISSIVE' AND ((tablename='wallets' AND policyname='wallet balances readable')
      OR (tablename='wallet_transactions' AND policyname='wallet transactions authenticated read')))=2`, 'original wallet read policies remain permissive')}
  ${assertion(`EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='wallet_transactions'
    AND policyname='dining_shared_member_required' AND permissive='RESTRICTIVE' AND cmd='SELECT'
    AND roles=ARRAY['authenticated']::name[])`, 'wallet ledger SELECT also requires Dining membership')}
`);

for (const [name, sql, state] of [
  ['wallet unknown person', "INSERT INTO public.wallets(person) VALUES ('Z')", '23514'],
  ['wallet duplicate person', "INSERT INTO public.wallets(person) VALUES ('A')", '23505'],
  ['ledger wallet foreign key', "DELETE FROM public.wallets WHERE person='A'", '23503'],
  ['ledger record foreign key', "INSERT INTO public.wallet_transactions(person,type,amount,balance_after,dining_record_id) VALUES ('A','topup',1,1,999)", '23503'],
  ['ledger reversal foreign key', "INSERT INTO public.wallet_transactions(person,type,amount,balance_after,reverses_transaction_id) VALUES ('A','reversal',1,1,999)", '23503'],
  ['ledger transaction type', "INSERT INTO public.wallet_transactions(person,type,amount,balance_after) VALUES ('A','invalid',1,1)", '23514'],
  ['ledger amount matches transaction sign', "INSERT INTO public.wallet_transactions(person,type,amount,balance_after) VALUES ('A','settlement',1,1)", '23514'],
  ['ledger nonnegative transfer index', "INSERT INTO public.wallet_transactions(person,type,amount,balance_after,transfer_index) VALUES ('A','topup',1,1,-1)", '23514'],
  ['ledger reference unique', "INSERT INTO public.wallet_transactions(person,type,amount,balance_after,reference_key) VALUES ('A','topup',1,1,'schema')", '23505'],
  ['ledger reversal source unique', "INSERT INTO public.wallet_transactions(person,type,amount,balance_after,reverses_transaction_id) SELECT 'A','reversal',1,1,id FROM public.wallet_transactions WHERE reference_key='schema'", '23505'],
  ['nonnegative side dish', 'UPDATE public.dining_records SET side_dish_total=-1 WHERE id=1', '23514'],
  ['settlement status allowed values', "UPDATE public.dining_records SET settlement_status='bogus' WHERE id=1", '23514'],
]) {
  add('Constraints', name, `
    INSERT INTO public.wallet_transactions(person,type,amount,balance_after,reference_key) VALUES ('A','settlement',-1,-1,'schema');
    INSERT INTO public.wallet_transactions(person,type,amount,balance_after,reverses_transaction_id)
      SELECT 'A','reversal',1,0,id FROM public.wallet_transactions WHERE reference_key='schema';
    ${reject(sql,state)}
  `);
}

add('Constraints', 'reconstructed dining schema accepts inputs blocked by V4.0.2 frontend', `
  INSERT INTO public.dining_records(id,total,side_dish_total,owed,paid)
    VALUES (10,-1,2,'{"A":-1}','{"S":-1}'),(11,'NaN','NaN','{}','{}'),(12,'Infinity','Infinity','{}','{}');
  ${assertion("(SELECT count(*) FROM public.dining_records WHERE id IN (10,11,12))=3", 'test baseline allows negative, excess and non-finite amounts')}
`, true);

add('Wallet Topup / Adjustment', 'successive topups and signed adjustments preserve rounded ledger and per-person balances', `
  ${auth}
  ${select(apply('A','topup',150,'  first  ','top1'))}
  ${select(apply('A','topup',"'0.25'",null,'top2'))}
  ${select(apply('A','adjustment',"'1.05'",'  count  ','adj1'))}
  ${select(apply('A','adjustment',"-200.55",'correction','adj2'))}
  ${assertion(`${balance('A')}=-49.25 AND ${balance('S')}=0`,'negative wallet and separate recipient')}
  ${assertion("(SELECT array_agg(amount ORDER BY id) FROM public.wallet_transactions)=ARRAY[150,0.25,1.05,-200.55]::numeric[]", 'amounts')}
  ${assertion("(SELECT array_agg(balance_after ORDER BY id) FROM public.wallet_transactions)=ARRAY[150,150.25,151.30,-49.25]::numeric[]", 'balance_after')}
  ${assertion("(SELECT array_agg(type ORDER BY id) FROM public.wallet_transactions)=ARRAY['topup','topup','adjustment','adjustment']", 'types')}
  ${assertion("(SELECT array_agg(reference_key ORDER BY id) FROM public.wallet_transactions)=ARRAY['top1','top2','adj1','adj2']", 'reference keys')}
  ${assertion("(SELECT array_agg(note ORDER BY id) FROM public.wallet_transactions)=ARRAY['first',NULL,'count','correction']::text[]", 'trimmed notes')}
  ${assertion("(SELECT sum(amount) FROM public.wallet_transactions WHERE person='A')=dining_test.balance('A')", 'wallet equals ledger')}
`);

const invalidChanges = [
  ['blank adjustment note', top("'A'","'adjustment'",1,"'  '","'bad'"), 'P0001','adjustment note'],
  ['invalid person', apply('Z','topup',1,null,'bad'), 'P0001','invalid wallet person'],
  ['invalid type', apply('A','settlement',1,null,'bad'), 'P0001','invalid wallet operation'],
  ['zero', apply('A','topup',0,null,'bad'), 'P0001','amount must be'],
  ['negative topup', apply('A','topup',-1,null,'bad'), 'P0001','topup must be positive'],
  ['more than two decimals', apply('A','topup','1.001',null,'bad'), 'P0001','amount must be'],
  ['blank reference', apply('A','topup',1,null,' '), 'P0001','reference key'],
  ['NULL amount', apply('A','topup','NULL',null,'bad'), 'P0001','amount must be'],
  ['NULL reference', top("'A'","'topup'",1,'NULL','NULL'), 'P0001','reference key'],
  ['NULL member', top('NULL',"'topup'",1,'NULL',"'bad'"), 'P0001','wallet not found'],
  ['NULL type', top("'A'",'NULL',1,'NULL',"'bad'"), '23502'],
  ['numeric NaN must be rejected', apply('A','topup',"'NaN'::numeric",null,'bad'), null],
  ['numeric positive infinity', apply('A','topup',"'Infinity'::numeric",null,'bad'), '22003'],
  ['numeric negative infinity', apply('A','adjustment',"'-Infinity'::numeric",'synthetic','bad'), '22003'],
  ['numeric(14,2) overflow', apply('A','topup','1000000000000',null,'bad'), '22003'],
];
for (const [name, expression, state, message] of invalidChanges) {
  add('Wallet Topup / Adjustment', name, `
    ${auth}
    ${reject(select(expression),state,message)}
    ${assertion(`${balance('A')}=0 AND ${rows}=0`,'rejected operation must not change wallet or ledger')}
  `);
}

add('Wallet Topup / Adjustment', 'maximum stored balance is valid and another cent rolls back', `
  ${auth}
  ${select(apply('P','topup','999999999999.99',null,'max'))}
  ${reject(select(apply('P','topup','0.01',null,'overflow')),'22003')}
  ${assertion(`${balance('P')}=999999999999.99 AND ${rows}=1`,'overflow leaves prior wallet and ledger intact')}
`);

add('Settlement', '150 minus 200 then plus 500 preserves recipient and ledger metadata', `
  ${auth}
  ${meal(10)}
  ${select(apply('A','topup',150,null,'initial'))}
  ${select(settlement(10,0,'settled'))}
  ${assertion(`${balance('A')}=-50 AND ${balance('S')}=0`,'negative balance and recipient unchanged')}
  ${assertion(`${status(10)}='settled' AND ${transfers(10)}->0 @> '{"from":"A","to":"S","settled":true,"settlement_method":"wallet","wallet_reference_key":"settled"}'`, 'stored status and transfer')}
  ${assertion(`EXISTS (SELECT FROM public.wallet_transactions WHERE reference_key='settled' AND amount=-200 AND balance_after=-50
    AND transfer_from='A' AND transfer_to='S' AND dining_record_id=10 AND transfer_index=0
    AND type='settlement' AND id=(${transfers(10)}->0->>'wallet_transaction_id')::bigint
    AND ((${transfers(10)}->0->>'settled_at')::timestamptz)=created_at)`, 'transfer metadata links the real debit')}
  ${select(apply('A','topup',500,null,'after'))}
  ${assertion(`${balance('A')}=450 AND ${rows}=3`,'final balance and three ledger entries')}
`);

add('Settlement', 'positive, zero and already negative wallets settle fractional transfers', `
  ${auth}
  ${meal(10,[transfer(3.01),transfer(1.11,{from:'E'}),transfer(0.22,{from:'E'})])}
  ${select(apply('A','topup',10,null,'start'))}
  ${select(settlement(10,0,'p'))}
  ${assertion(`${balance('A')}=6.99 AND ${status(10)}='partial'`,'positive wallet, partial result')}
  ${select(settlement(10,1,'z'))}
  ${assertion(`${balance('E')}=-1.11`,'from zero')}
  ${select(settlement(10,2,'n'))}
  ${assertion(`${balance('E')}=-1.33 AND ${status(10)}='settled'`,'already negative, all settled')}
  ${reject(select(settlement(10,2,'another')),'P0001','already settled')}
  ${assertion(`${rows}=4`,'extra attempt leaves ledger intact')}
`);

add('Settlement', 'legacy upgrade and multiple transfer statuses', `
  ${auth}
  ${meal(10,[{from:'A',to:'S',amount:20},{from:'E',to:'S',amount:30}],'unknown')}
  ${assertion(`${status(10)}='unknown'`,'starting legacy status')}
  ${select(settlement(10,0,'legacy0'))}
  ${assertion(`${status(10)}='partial' AND ${transfers(10)}->1 @> '{"settled":false,"settled_at":null,"settlement_method":null}'`, 'remaining legacy transfer upgrade')}
  ${select(settlement(10,1,'legacy1'))}
  ${assertion(`${status(10)}='settled'`,'all complete')}
  ${select(reversal(10,1,'undo1'))}
  ${assertion(`${status(10)}='partial'`,'one still complete')}
  ${select(reversal(10,0,'undo0'))}
  ${assertion(`${status(10)}='unsettled'`,'both undone')}
`);

for (const [name, entry, expression, state, message] of [
  ['missing record', transfer(), settlement(999,0,'bad'), 'P0001','dining record not found'],
  ['absent transfer index', transfer(), settlement(10,1,'bad'), 'P0001','transfer not found'],
  ['negative transfer index', transfer(), settlement(10,-1,'bad'), 'P0001','invalid transfer index'],
  ['NULL transfer index', transfer(), settlement(10,'NULL','bad'), 'P0001','invalid transfer index'],
  ['nonpositive transfer', transfer(0), settlement(10,0,'bad'), 'P0001','invalid transfer'],
  ['non-numeric transfer', transfer('bad'), settlement(10,0,'bad'), '22P02'],
  ['numeric NaN transfer must be rejected', transfer('NaN'), settlement(10,0,'bad'), null],
  ['invalid transfer payer', transfer(200,{from:'Z'}), settlement(10,0,'bad'), 'P0001','invalid transfer'],
  ['missing transfer recipient', transfer(200,{to:null}), settlement(10,0,'bad'), 'P0001','invalid transfer'],
  ['unknown transfer recipient must be rejected', transfer(200,{to:'Z'}), settlement(10,0,'bad'), null],
  ['blank reference', transfer(), settlement(10,0,' '), 'P0001','reference key'],
]) {
  add('Settlement', name, `
    ${auth}
    ${meal(10,[entry])}
    ${reject(select(expression),state,message)}
    ${assertion(`${rows}=0 AND ${balance('A')}=0 AND ${status(10)}='unsettled'`,'no mutation from invalid settlement')}
  `);
}

add('Reversal', 'refund links original settlement and a new reference can settle the next cycle', `
  ${auth}
  ${meal(10)}
  ${select(settlement(10,0,'settled'))}
  ${select(reversal(10,0,'reversed'))}
  ${assertion(`${balance('A')}=0 AND ${rows}=2 AND ${status(10)}='unsettled'`,'refund restores balance, retaining both rows')}
  ${assertion(`${transfers(10)}->0 @> '{"settled":false,"settled_at":null,"settlement_method":null,"wallet_cycle":1}'
    AND NOT ((${transfers(10)}->0) ?| ARRAY['wallet_transaction_id','wallet_reference_key'])`, 'transfer metadata cleared')}
  ${assertion(`EXISTS (SELECT FROM public.wallet_transactions refund JOIN public.wallet_transactions debit
     ON refund.reverses_transaction_id=debit.id WHERE refund.reference_key='reversed' AND debit.reference_key='settled'
     AND debit.amount=-200 AND refund.amount=200 AND refund.balance_after=0 AND refund.type='reversal')`, 'reversal audit link')}
  ${select(settlement(10,0,'second-cycle'))}
  ${assertion(`${status(10)}='settled' AND ${balance('A')}=-200 AND ${rows}=3`,'new cycle allowed')}
`);

for (const [name, entry, message] of [
  ['unsettled transfer cannot be reversed', transfer(), 'transfer is not wallet-settled'],
  ['cash transfer cannot be reversed by wallet', transfer(200,{settled:true,settlement_method:'cash'}), 'transfer is not wallet-settled'],
  ['missing source ledger id', transfer(200,{settled:true,settlement_method:'wallet',wallet_transaction_id:999}), 'wallet settlement transaction not found'],
]) {
  add('Reversal', name, `
    ${auth}
    ${meal(10,[entry],entry.settled?'settled':'unsettled')}
    ${reject(select(reversal(10,0,'bad')),'P0001',message)}
    ${assertion(`${rows}=0 AND ${balance('A')}=0`,'no refund')}
  `);
}

add('Reversal', 'reject a ledger source belonging to a different transfer or record', `
  ${auth}
  ${meal(10)}
  ${meal(11,[transfer(5,{from:'E',settled:true,settlement_method:'wallet'})],'settled')}
  ${select(settlement(10,0,'source'))}
  ${owner}
  UPDATE public.dining_records SET transfers=jsonb_set(jsonb_set(transfers,'{0,wallet_transaction_id}',
    (SELECT to_jsonb(id) FROM public.wallet_transactions WHERE reference_key='source')),
    '{0,wallet_reference_key}','"source"'::jsonb) WHERE id=11;
  ${auth}
  DO $body$
  DECLARE before jsonb := dining_test.snapshot(11);
  BEGIN
    PERFORM dining_test.reject(${quote(select(reversal(11,0,'wrong-source')))},'P0001','source integrity conflict');
    PERFORM dining_test.ok(dining_test.snapshot(11)=before,'foreign refund preserves record and all balances');
  END $body$;
  ${assertion(`${rows}=1 AND ${balance('A')}=-200 AND ${balance('E')}=0`,'foreign metadata must not refund')}
`);

module.exports = { cases, add, auth, memberSubject, owner, assertion, reject, apply, settlement, reversal, select, status, transfers, rows, balance, quote, transfer, meal };
