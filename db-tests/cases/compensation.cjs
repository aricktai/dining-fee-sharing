'use strict';

const { add, auth, owner, assertion, reject, settlement, reversal, select, meal, quote } = require('./wallet.cjs');

const relation = 'public.dining_wallet_manual_compensations';
const insert = (debit = 70001, credit = 70002, record = 900001) =>
  `INSERT INTO ${relation}(settlement_id,adjustment_id,original_record_id,confirmation_reason,confirmed_at)
    VALUES(${debit},${credit},${record},'Synthetic operator confirmation',clock_timestamp());`;
const ledger = `
  INSERT INTO public.wallet_transactions(id,person,type,amount,balance_after,transfer_index,transfer_from,transfer_to,reference_key)
  VALUES (70001,'A','settlement',-20,-20,0,'A','S','wallet-settlement:900001:0:A:S:2000:0'),
    (70003,'A','settlement',-20,-40,0,'A','S','wallet-settlement:900002:0:A:S:2000:0');
  INSERT INTO public.wallet_transactions(id,person,type,amount,balance_after,reference_key)
  VALUES (70002,'A','adjustment',20,-20,'synthetic-credit'),(70004,'A','adjustment',20,0,'synthetic-second-credit'),
    (70005,'A','topup',20,20,'synthetic-topup'),(70006,'S','adjustment',20,20,'synthetic-other-person'),
    (70007,'A','adjustment',19,39,'synthetic-wrong-amount'),(70008,'A','adjustment',-20,19,'synthetic-negative');
`;
const preserved = (sql, expected = '') => `
  DO $body$
  DECLARE before jsonb := dining_test.snapshot(900001);
  BEGIN
    ${expected
      ? `PERFORM dining_test.reject(${quote(sql)},${quote(expected)},NULL);`
      : `EXECUTE ${quote(sql)};`}
    PERFORM dining_test.ok(dining_test.snapshot(900001)=before,'wallet balances, ledger rows and refs are identical');
  END $body$;
`;

add('Compensation','confirmed association preserves complete ledger and balances', `
  ${ledger}
  ${assertion(`NOT EXISTS(SELECT FROM ${relation})`,'existing adjustments do not auto-confirm orphan debits')}
  ${preserved(insert())}
  ${assertion(`EXISTS(SELECT FROM ${relation} WHERE settlement_id=70001 AND adjustment_id=70002
    AND original_record_id=900001 AND classification='historical_manual_compensation'
    AND recorded_by=current_user AND confirmed_at<=recorded_at)`,'association has confirmation and audit metadata')}
  ${assertion(`NOT EXISTS(SELECT FROM ${relation} WHERE settlement_id=70003)`,'unmatched orphan remains unresolved')}
`);

for (const [name, sql, state, setup = ''] of [
  ['same debit twice',insert(70001,70004),'23505',insert()],
  ['different debit reuses adjustment',insert(70003,70002,900002),'23505',insert()],
  ['person mismatch',insert(70001,70006),'P0001'],
  ['amount mismatch',insert(70001,70007),'P0001'],
  ['negative adjustment',insert(70001,70008),'P0001'],
  ['credit is topup',insert(70001,70005),'P0001'],
  ['debit is adjustment',insert(70004),'P0001'],
  ['reference belongs to another meal',insert(70001,70002,900009),'P0001'],
  ['original meal still exists',insert(),'P0001',meal(900001)],
  ['a reversal already exists',insert(),'P0001',`INSERT INTO public.wallet_transactions
    (id,person,type,amount,balance_after,reverses_transaction_id,reference_key)
    VALUES (70009,'A','reversal',20,20,70001,'synthetic-existing-refund');`],
]) {
  add('Compensation',name+' is rejected without wallet or ledger changes', `
    ${ledger}
    ${setup}
    ${preserved(sql,state)}
    ${assertion(`(SELECT count(*) FROM ${relation})=${setup.startsWith('INSERT INTO '+relation)?1:0}`,'failed statement creates no association')}
  `);
}

add('Compensation','confirmed debit cannot become a normal refundable debit', `
  ${ledger}
  ${insert()}
  ${meal(900001,[{from:'A',to:'S',amount:20,settled:true,settlement_method:'wallet',
    wallet_transaction_id:70001,wallet_reference_key:'wallet-settlement:900001:0:A:S:2000:0'}],'settled')}
  UPDATE public.wallet_transactions SET dining_record_id=900001 WHERE id=70001;
  ${auth}
  ${preserved(select(reversal(900001,0,'wallet-reversal:70001')),'P0001')}
  ${reject(select(reversal(900001,0,'wallet-reversal:70001')),'P0001','already manually compensated')}
`);

for (const role of ['anon','authenticated']) {
  const allowed = role==='authenticated';
  add('RLS / Grants',role+' effective Dining table and column grants are least privilege', `
    ${ledger}
    ${insert()}
    ${meal(10)}
    ${allowed?auth:`SET LOCAL ROLE ${role};`}
    ${assertion(`has_table_privilege(current_user,'public.dining_records','SELECT') AND
      has_table_privilege(current_user,'public.dining_records','INSERT') AND
      has_table_privilege(current_user,'public.dining_records','DELETE')=${allowed}`,'expected table access')}
    ${assertion(`NOT has_any_column_privilege(current_user,'public.dining_records','UPDATE') AND
      NOT has_any_column_privilege(current_user,'public.dining_records','REFERENCES') AND
      NOT EXISTS(SELECT FROM unnest(ARRAY['TRUNCATE','TRIGGER','MAINTAIN']) p
        WHERE has_table_privilege(current_user,'public.dining_records',p))`,'no surplus effective privileges')}
    ${reject("UPDATE public.dining_records SET restaurant='forbidden' WHERE id=10",'42501')}
    ${reject('TRUNCATE public.dining_records','42501')}
    ${reject(insert(),'42501')}
    ${reject('SELECT * FROM '+relation,'42501')}
    ${reject('UPDATE '+relation+" SET confirmation_reason='forbidden'",'42501')}
    ${reject('DELETE FROM '+relation,'42501')}
    ${allowed ? select(settlement(10,0,'still-allowed'))+
      reject('DELETE FROM public.dining_records WHERE id=10','P0001','dining_wallet_delete_blocked')+
      select(reversal(10,0,'still-reversible'))+'DELETE FROM public.dining_records WHERE id=10;'
      : reject('DELETE FROM public.dining_records WHERE id=10','42501')}
    ${owner}
    ${assertion(`(SELECT count(*) FROM ${relation})=1`,'clients cannot change the historical association')}
  `);
}
