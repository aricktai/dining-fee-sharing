'use strict';

const { add, auth, owner, assertion, reject, apply, settlement, reversal, select,
  status, transfers, rows, balance, quote, transfer, meal } = require('./wallet.cjs');

const cash = (id, index, settled, timestamp = null) => `public.set_transfer_cash(${id},${index},${settled},${timestamp === null ? 'NULL' : quote(timestamp)})`;
const remove = id => `DELETE FROM public.dining_records WHERE id=${id};`;
const blocked = (operation, message) => `
  DO $body$
  DECLARE before jsonb := dining_test.snapshot(10);
  BEGIN
    PERFORM dining_test.reject(${quote(operation)},'P0001',${quote(message)});
    PERFORM dining_test.ok(dining_test.snapshot(10)=before,'rejected write preserves wallet, ledger and dining row');
  END $body$;`;

add('Settlement', 'cash RPC preserves original time on retry and cancels only the targeted cash generation', `
  ${meal(10,[{from:'A',to:'S',amount:20},transfer(33,{from:'E'})],'unknown')}
  ${auth}
  ${select(cash(10,0,true))}
  DO $body$
  DECLARE before jsonb := dining_test.snapshot(10);
    settled_at text := ${transfers(10)}->0->>'settled_at';
  BEGIN
    PERFORM dining_test.ok(settled_at::timestamptz IS NOT NULL AND ${status(10)}='partial','valid cash timestamp');
    PERFORM public.set_transfer_cash(10,0,true);
    PERFORM dining_test.ok(dining_test.snapshot(10)=before,'cash retry preserves timestamp and all data');
    PERFORM dining_test.reject('SELECT public.set_transfer_cash(10,0,false,''stale'')','P0001','cash settlement has changed');
    PERFORM public.set_transfer_cash(10,0,false,settled_at);
  END $body$;
  ${assertion(`${status(10)}='unsettled' AND ${rows}=0 AND ${balance('A')}=0 AND ${balance('S')}=0
    AND ${transfers(10)}->0 @> '{"settled":false,"settled_at":null,"settlement_method":null}'
    AND ${transfers(10)}->1=${quote(JSON.stringify(transfer(33,{from:'E'})))}::jsonb`,'cash leaves wallets and adjacent transfer unchanged')}
`);

add('Settlement', 'untracked legacy cash cancellation needs a ledger-free transfer', `
  ${meal(10,[transfer(20,{settled:true,settlement_method:undefined})],'settled')}
  ${auth}
  ${select(cash(10,0,false))}
  ${assertion(`${status(10)}='unsettled' AND ${rows}=0`,'legacy cash may reopen without a debit')}
  ${select(settlement(10,0,'active'))}
  ${blocked(select(cash(10,0,true)),'must be reversed')}
  ${blocked(select(cash(10,0,false)),'must be reversed')}
  ${owner}
  UPDATE public.dining_records SET transfers=jsonb_build_array((transfers->0)-'settlement_method'-'wallet_transaction_id'-'wallet_reference_key'-'settled_at')
    WHERE id=10;
  ${auth}
  ${blocked(select(cash(10,0,false)),'must be reversed')}
`);

for (const [name, fields] of [
  ['same person',{to:'A'}], ['infinity',{amount:'Infinity'}], ['negative infinity',{amount:'-Infinity'}],
  ['fraction beyond cents',{amount:0.001}], ['missing amount',{amount:null}], ['invalid state',{settled:'false'}],
  ['over numeric range',{amount:1000000000000}],
]) {
  add('Settlement','invalid transfer: '+name,`
    ${meal(10,[transfer(20,fields)])}
    ${auth}
    ${blocked(select(settlement(10,0,'invalid')),'invalid transfer')}
  `);
}

add('RLS / Grants','missing subject, anonymous sign-in and missing anonymous claim are rejected',`
  ${meal(10)}
  ${auth}
  SET LOCAL request.jwt.claim.sub='';
  ${reject(select(cash(10,0,true)),'42501','authentication required')}
  ${auth}
  SET LOCAL request.jwt.claim.is_anonymous='true';
  ${reject(select(apply('A','topup',1,null,'anonymous')),'42501','authentication required')}
  ${reject(select(settlement(10,0,'anonymous')),'42501','authentication required')}
  SET LOCAL request.jwt.claim.is_anonymous='';
  ${reject(select(reversal(10,0,'anonymous')),'42501','authentication required')}
  ${reject("SELECT public.dining_wallet_settlement(10,0,'private',false)",'42501','permission denied')}
  ${auth}
  ${assertion(`${rows}=0 AND ${status(10)}='unsettled' AND ${balance('A')}=0`,'auth failures leave everything untouched')}
`);

add('Delete / Cash-wallet consistency','legacy direct UPDATE and insert cannot forge settlement state or modify terms',`
  ${meal(10)}
  GRANT UPDATE ON public.dining_records TO authenticated;
  ${auth}
  ${select(settlement(10,0,'active'))}
  SET LOCAL dining.settlement_internal='true';
  ${blocked("UPDATE public.dining_records SET transfers=transfers #- '{0,wallet_transaction_id}' WHERE id=10",'use settlement RPC')}
  ${blocked("UPDATE public.dining_records SET transfers=transfers #- '{0,wallet_reference_key}' WHERE id=10",'use settlement RPC')}
  ${blocked("UPDATE public.dining_records SET transfers=jsonb_set(transfers,'{0,wallet_cycle}','8') WHERE id=10",'use settlement RPC')}
  ${blocked("UPDATE public.dining_records SET transfers=jsonb_set(transfers,'{0,amount}','1') WHERE id=10",'use settlement RPC')}
  ${blocked("UPDATE public.dining_records SET transfers=jsonb_set(transfers,'{0,from}','\"P\"') WHERE id=10",'use settlement RPC')}
  ${blocked("UPDATE public.dining_records SET transfers=jsonb_set(transfers,'{0,to}','\"P\"') WHERE id=10",'use settlement RPC')}
  ${blocked("UPDATE public.dining_records SET settlement_status='unsettled' WHERE id=10",'use settlement RPC')}
  ${reject("INSERT INTO public.dining_records(id,transfers) VALUES(13,'[{\"settled\":true,\"settlement_method\":\"wallet\"}]')",'P0001','cannot include settled')}
  INSERT INTO public.dining_records(id,record_date,transfers,settlement_status)
    VALUES (14,current_date-1,'[{"from":"A","to":"S","amount":10,"settled":false}]','unsettled');
  ${assertion(`${status(14)}='unsettled'`,'authenticated backfill still works')}
`);

add('Delete / Cash-wallet consistency','single active debit blocks legacy or direct DELETE and never auto-refunds',`
  ${meal(10)}
  ${auth}
  ${select(settlement(10,0,'active'))}
  ${blocked(remove(10),'dining_wallet_delete_blocked')}
  ${owner}
  ${blocked(remove(10),'dining_wallet_delete_blocked')}
  UPDATE public.dining_records SET transfers='[]',settlement_status='not_required' WHERE id=10;
  ${auth}
  ${blocked(remove(10),'dining_wallet_delete_blocked')}
  ${assertion(`${rows}=1 AND ${balance('A')}=-200`,'missing metadata cannot permit deletion or implicit refund')}
`);

add('Delete / Cash-wallet consistency','multiple debits require every refund before deletion and keep audit identity',`
  ${meal(10,[transfer(),transfer(25,{from:'E'})])}
  ${auth}
  ${select(settlement(10,0,'a'))}
  ${select(settlement(10,1,'e'))}
  ${blocked(remove(10),'dining_wallet_delete_blocked')}
  ${select(reversal(10,0,'a-undo'))}
  ${blocked(remove(10),'dining_wallet_delete_blocked')}
  ${select(reversal(10,1,'e-undo'))}
  ${remove(10)}
  ${assertion(`${rows}=4 AND ${balance('A')}=0 AND ${balance('E')}=0 AND NOT EXISTS (
    SELECT FROM public.wallet_transactions WHERE dining_record_id IS NOT NULL OR operation_record_id IS DISTINCT FROM 10)`,
    'delete only detaches FK; audit IDs and finances retained')}
  ${assertion(reversal(10,1,'e-undo')+" @> '{\"already_processed\":true}'",'refund retry remains safe after deletion')}
  ${assertion(settlement(10,1,'e')+" @> '{\"already_processed\":true}'",'debit retry remains safe after deletion')}
`);

add('Delete / Cash-wallet consistency','partially cash-settled record deletes without ledger effects',`
  ${meal(10,[transfer(),transfer(35,{from:'E'})])}
  ${auth}
  ${select(cash(10,0,true))}
  ${assertion(`${status(10)}='partial'`,'only one cash transfer settled')}
  ${remove(10)}
  ${assertion(`NOT EXISTS(SELECT FROM public.dining_records WHERE id=10) AND ${rows}=0`,'safe deletion')}
`);

add('Idempotency','old debit and refund retries cannot debit or reverse the next cycle',`
  ${meal(10)}
  ${auth}
  ${select(settlement(10,0,'wallet-settlement:10:0:A:S:20000:0'))}
  ${select(reversal(10,0,'first-undo'))}
  ${select(settlement(10,0,'wallet-settlement:10:0:A:S:20000:1'))}
  ${assertion(settlement(10,0,'wallet-settlement:10:0:A:S:20000:0')+" @> '{\"already_processed\":true}'",'old reference reports original debit')}
  ${assertion(reversal(10,0,'first-undo')+" @> '{\"already_processed\":true}'",'old reference reports original refund')}
  ${blocked(select(reversal(10,0,'wallet-reversal:999')),'reference key conflict')}
  ${assertion(`${rows}=3 AND ${balance('A')}=-200 AND ${status(10)}='settled' AND
    ${transfers(10)}->0->>'wallet_cycle'='1'`,'latest debit remains active')}
  ${owner}
  UPDATE public.dining_records SET transfers=jsonb_set(transfers,'{0,to}','"P"') WHERE id=10;
  ${auth}
  ${blocked(select(settlement(10,0,'wallet-settlement:10:0:A:S:20000:1')),'reference key conflict')}
`);

add('Idempotency','adjustment note is part of operation identity',`
  ${auth}
  ${select(apply('A','adjustment',15,'original','note-key'))}
  ${blocked(select(apply('A','adjustment',15,'modified','note-key')),'reference key conflict')}
  ${assertion(`${rows}=1 AND ${balance('A')}=15 AND
    (SELECT note FROM public.wallet_transactions WHERE reference_key='note-key')='original'`,'audit note retained')}
`);

add('Idempotency','a reversed transaction reference belongs only to its original meal',`
  ${meal(10)}
  ${meal(11)}
  ${auth}
  ${select(settlement(11,0,'original'))}
  ${select(reversal(11,0,'refund'))}
  ${blocked(select(settlement(10,0,'original')),'reference key conflict')}
  ${assertion(`${rows}=2 AND ${balance('A')}=0 AND ${status(10)}='unsettled' AND ${status(11)}='unsettled'`,
    'competing meal cannot claim original debit')}
`);

module.exports = { cash, remove };
