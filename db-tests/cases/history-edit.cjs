'use strict';

const { add, auth, owner, assertion, reject, quote } = require('./wallet.cjs');
const group = 'History edit';
const draft = {
  participants: ['S','E','J'], total: 100.5, side_dish_total: 0, split_mode:'average', pay_mode:'single', payer:'S',
};
const terms = quote(JSON.stringify(draft))+'::jsonb';
const pending = JSON.stringify([{from:'A',to:'S',amount:30,settled:false,settled_at:null,settlement_method:null}]);
const seed = `INSERT INTO public.dining_records(id,restaurant,participants,total,owed,paid,split_mode,pay_mode,transfers,settlement_status)
  VALUES (60,'Original', '["A","S"]',60,'{"A":30,"S":30}','{"S":60}','average','single',${quote(pending)},'unsettled');`;
const edit = "public.dining_edit_history(60,0,'New restaurant','New note'";
const preview = edit+','+terms+',true)';
const commit = edit+','+terms+",false,("+preview+")->'transfers')";

add(group,'legacy and settled text edits preserve the original financial fields while notes are private',`
  ${seed}
  ${auth}
  SELECT public.set_transfer_cash(60,0,true);
  CREATE TEMP TABLE before_history_terms AS SELECT transfers,owed,paid,total,participants FROM public.dining_records WHERE id=60;
  SELECT ${edit});
  ${assertion("EXISTS(SELECT FROM public.dining_records r JOIN before_history_terms b ON r.transfers=b.transfers AND r.owed=b.owed AND r.paid=b.paid AND r.total=b.total AND r.participants=b.participants WHERE r.id=60 AND r.restaurant='New restaurant')",'unchanged finance and settlement')}
  ${assertion("(SELECT note FROM public.dining_history_notes WHERE record_id=60)='New note'",'shared notes readable')}
  ${reject("DELETE FROM public.dining_history_notes WHERE record_id=60",'42501')}
  ${reject("SELECT "+preview,'P0001','DINING_HISTORY_STALE')}
  ${reject("SELECT public.dining_edit_history(1,0,'Legacy','',"+terms+",true)",'P0001','DINING_HISTORY_FINANCE_LOCKED')}
  SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
  ${assertion("(SELECT count(note) FROM public.dining_history_notes)=0",'nonmember cannot read notes')}
  ${reject("SELECT public.dining_edit_history(60,1,'Denied','x')",'42501')}
  ${owner} SET LOCAL ROLE anon;
  ${reject('SELECT note FROM public.dining_history_notes','42501')}
`);

add(group,'preview shows exact A remainder, rejects missing confirmation and old settlement actions',`
  ${seed}
  ${auth}
  ${assertion("(("+preview+")->'owed')='{\"A\":1.5,\"S\":33,\"E\":33,\"J\":33}'::jsonb",'Taipei Dining V4.1 precision and nonparticipant A')}
  ${reject("SELECT "+edit+','+terms+")",'P0001','DINING_HISTORY_PREVIEW_REQUIRED')}
  SELECT ${commit};
  ${assertion("(SELECT settlement_revision=1 AND history_revision=1 AND total=100.50 FROM public.dining_records WHERE id=60)",'financial revision saved')}
  ${reject('SELECT public.set_transfer_cash(60,0,true)','P0001','DINING_SETTLEMENT_STALE')}
  ${reject("SELECT public.settle_transfer_with_wallet(60,0,'obsolete')",'P0001','DINING_SETTLEMENT_STALE')}
  ${reject('SELECT public.dining_cash_at_revision(60,0,true,0)','P0001','DINING_SETTLEMENT_STALE')}
  ${reject("SELECT public.dining_wallet_at_revision(60,0,'obsolete',false,0)",'P0001','DINING_SETTLEMENT_STALE')}
  ${assertion('(SELECT count(*) FROM public.wallet_transactions)=0','stale calls never write ledger')}
  SELECT public.dining_cash_at_revision(60,0,true,1);
  ${assertion("(SELECT NOT history_finance_open FROM public.dining_records WHERE id=60)",'successful settlement closes eligibility')}
`);

add(group,'cash cancellation and wallet reversal never reopen financial editing',`
  ${seed}
  INSERT INTO public.dining_records(id,transfers,settlement_status) VALUES (61,${quote(pending)},'unsettled');
  ${auth}
  SELECT public.set_transfer_cash(60,0,true);
  SELECT public.set_transfer_cash(60,0,false,transfers->0->>'settled_at') FROM public.dining_records WHERE id=60;
  ${reject("SELECT "+preview,'P0001','DINING_HISTORY_FINANCE_LOCKED')}
  SELECT public.settle_transfer_with_wallet(61,0,'history-wallet');
  SELECT public.reverse_wallet_settlement(61,0,'wallet-reversal:'||(SELECT id FROM public.wallet_transactions WHERE reference_key='history-wallet'));
  ${reject("SELECT public.dining_edit_history(61,0,'After reversal','',"+terms+",true)",'P0001','DINING_HISTORY_FINANCE_LOCKED')}
  ${assertion("(SELECT bool_and(NOT history_finance_open) FROM public.dining_records WHERE id IN (60,61))",'both remain closed')}
  ${assertion("(SELECT balance FROM public.wallets WHERE person='A')=0",'ledger restored only by original reversal')}
`);

add(group,'financial edit validates cents, participant list, individual split and paid sum',`
  ${seed}
  ${auth}
  ${reject("SELECT "+edit+','+quote(JSON.stringify({...draft,total:100.501}))+",true)",'22023','DINING_HISTORY_INVALID_AMOUNT')}
  ${reject("SELECT "+edit+','+quote(JSON.stringify({...draft,participants:['S','S']}))+",true)",'22023','DINING_HISTORY_INVALID_SPLIT')}
  ${reject("SELECT "+edit+','+quote(JSON.stringify({...draft,pay_mode:'multi',paid:{S:99}}))+",true)",'22023','DINING_HISTORY_PAID_TOTAL')}
  ${assertion("(("+edit+','+quote(JSON.stringify({
    ...draft,participants:['A','S'],total:50.01,side_dish_total:0.01,split_mode:'individual',
    pay_mode:'multi',meals:{A:20,S:30},paid:{S:25,P:25.01},
  }))+",true))->'owed')='{\"A\":20.01,\"S\":30}'::jsonb",'stable individual side-dish cent')}
`);
