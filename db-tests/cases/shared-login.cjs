'use strict';

const { add, auth, owner, assertion, reject, apply, settlement, reversal, select, meal } = require('./wallet.cjs');
const { cash } = require('./hardening.cjs');

const signatures = [
  apply('A','topup',20,null,'another-topup'), settlement(10,0,'another-settlement'),
  reversal(10,0,'another-reversal'), cash(10,0,true),
];
const seedHistory = `${meal(10)}
  UPDATE public.dining_records SET record_date=current_date-1 WHERE id=10;
  ${auth}
  ${select(apply('A','topup',25,null,'synthetic-shared-member-seed'))}
  ${owner}`;
const deniedAccounting = signatures.map(call=>reject(select(call),'42501','Dining membership')).join('\n');
const privateObjects = [
  'SELECT * FROM public.dining_shared_login',
  'DELETE FROM public.dining_shared_login',
  "INSERT INTO public.dining_shared_login(subject) VALUES ('00000000-0000-4000-8000-000000000002')",
  "UPDATE public.dining_shared_login SET subject='00000000-0000-4000-8000-000000000002'",
  'SELECT public.dining_require_wallet_auth()',
  'SELECT public.dining_lock_transfer(10,0)',
  'SELECT * FROM public.dining_wallet_manual_compensations',
].map(sql=>reject(sql,'42501')).join('\n');

add('Dining membership','bound shared login retains history, backfill, accounting and safe deletion', `
  ${seedHistory}
  ${auth}
  ${assertion('public.dining_is_shared_member()','mapped identity accepted')}
  ${assertion('(SELECT count(*) FROM public.dining_records WHERE id=10)=1','history visible to Dining')}
  ${assertion('(SELECT count(*) FROM public.wallet_transactions)=1','ledger visible to Dining')}
  INSERT INTO public.dining_records(id,record_date) VALUES (11,current_date-2);
  ${select(cash(10,0,true))}
  SELECT public.set_transfer_cash(10,0,false,transfers->0->>'settled_at')
    FROM public.dining_records WHERE id=10;
  ${select(settlement(10,0,'bound-debit'))}
  ${reject('DELETE FROM public.dining_records WHERE id=10','P0001','dining_wallet_delete_blocked')}
  ${select(reversal(10,0,'bound-reversal'))}
  DELETE FROM public.dining_records WHERE id IN (10,11);
  ${assertion("(SELECT count(*) FROM public.dining_records WHERE id IN (10,11))=0 AND dining_test.balance('A')=25",'safe delete and accounting preserved')}
  ${reject("UPDATE public.dining_records SET settlement_status='settled' WHERE id=1",'42501')}
  ${privateObjects}
`);

for (const [name, change] of [
  ['authenticated nonmember',"SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';"],
  ['anonymous sign-in using authenticated role',"SET LOCAL request.jwt.claim.is_anonymous='true';"],
  ['missing claims despite authenticated role',"SET LOCAL request.jwt.claim.role=''; SET LOCAL request.jwt.claim.sub=''; SET LOCAL request.jwt.claim.is_anonymous='';"],
  ['invalid subject',"SET LOCAL request.jwt.claim.sub='invalid-subject';"],
  ['no admin binding',`${owner} DELETE FROM public.dining_shared_login; ${auth}`],
]) {
  add('Dining membership',name+' cannot use historical or accounting operations', `
    ${seedHistory}
    ${auth}
    ${change}
    ${assertion('NOT public.dining_is_shared_member()','membership predicate denies request')}
    ${assertion('(SELECT count(*) FROM public.dining_records WHERE id=10)=0','broad permissive history policy is fenced')}
    ${assertion('(SELECT count(*) FROM public.wallet_transactions)=0','broad permissive ledger policy is fenced')}
    ${assertion('(SELECT count(*) FROM public.wallets)=5','public wallet summary remains available')}
    ${reject('INSERT INTO public.dining_records(id,record_date) VALUES (11,current_date-2)','42501')}
    WITH removed AS (DELETE FROM public.dining_records WHERE id=10 RETURNING id)
    SELECT dining_test.ok((SELECT count(*) FROM removed)=0,'delete is filtered');
    ${deniedAccounting}
    ${privateObjects}
    ${owner}
    ${assertion("EXISTS(SELECT FROM public.dining_records WHERE id=10) AND NOT EXISTS(SELECT FROM public.dining_records WHERE id=11) AND (SELECT count(*) FROM public.wallet_transactions)=1 AND dining_test.balance('A')=25",'denied operations leave records, ledger and balances unchanged')}
  `);
}

add('Dining membership','no JWT preserves only permitted public operations', `
  ${seedHistory}
  CREATE POLICY synthetic_accidental_public ON public.dining_records FOR ALL TO PUBLIC USING (true) WITH CHECK (true);
  SET LOCAL ROLE anon;
  SET LOCAL request.jwt.claim.role='';
  SET LOCAL request.jwt.claim.sub='';
  SET LOCAL request.jwt.claim.is_anonymous='';
  ${assertion('(SELECT count(*) FROM public.dining_records WHERE id=1)=1 AND (SELECT count(*) FROM public.dining_records WHERE id=10)=0','public sees only today even with a broad policy')}
  INSERT INTO public.dining_records(id,record_date) VALUES (11,current_date);
  ${reject('INSERT INTO public.dining_records(id,record_date) VALUES (12,current_date-2)','42501')}
  ${assertion('(SELECT count(*) FROM public.wallets)=5','public balance summary preserved')}
  ${reject('SELECT * FROM public.wallet_transactions','42501')}
  ${reject('DELETE FROM public.dining_records WHERE id=11','42501')}
  ${reject('SELECT public.dining_is_shared_member()','42501')}
  ${signatures.map(call=>reject(select(call),'42501')).join('\n')}
  ${privateObjects}
`);

add('Dining membership','administrator may bind only one shared login', `
  ${reject("INSERT INTO public.dining_shared_login(subject) VALUES ('00000000-0000-4000-8000-000000000002')",'23505')}
  ${reject("INSERT INTO public.dining_shared_login(singleton,subject) VALUES (false,'00000000-0000-4000-8000-000000000002')",'23514')}
  ${assertion('(SELECT count(*) FROM public.dining_shared_login)=1','exactly one approved identity')}
`);

add('Dining membership','anonymous access uses the Taipei day when the session date differs', `
  SELECT set_config('TimeZone', CASE WHEN (now() AT TIME ZONE 'Pacific/Kiritimati')::date
    <> (now() AT TIME ZONE 'Asia/Taipei')::date THEN 'Pacific/Kiritimati' ELSE 'Etc/GMT+12' END, true);
  ${assertion("current_date<>(now() AT TIME ZONE 'Asia/Taipei')::date",'fixture session and Taipei days differ')}
  SET LOCAL ROLE anon;
  SET LOCAL request.jwt.claim.role='';
  SET LOCAL request.jwt.claim.sub='';
  SET LOCAL request.jwt.claim.is_anonymous='';
  INSERT INTO public.dining_records(id,record_date) VALUES (11,(now() AT TIME ZONE 'Asia/Taipei')::date);
  ${assertion("EXISTS (SELECT FROM public.dining_records WHERE id=11 AND record_date=(now() AT TIME ZONE 'Asia/Taipei')::date)",'no-JWT client reads its Taipei-day insert')}
  ${reject('INSERT INTO public.dining_records(id,record_date) VALUES (12,current_date)','42501')}
`);
