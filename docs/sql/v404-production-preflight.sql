-- Manual, read-only preflight. Run as the intended Dining migration owner.
BEGIN READ ONLY;
DO $$
DECLARE missing text[]; counts jsonb;
BEGIN
  WITH required(t, columns) AS (VALUES
    ('dining_records',ARRAY['id','transfers','settlement_status']),
    ('wallets',ARRAY['person','balance','updated_at']),
    ('wallet_transactions',ARRAY['id','type','person','amount','balance_after','dining_record_id',
      'transfer_index','transfer_from','transfer_to','reference_key','reverses_transaction_id','created_at','note']))
  SELECT array_agg(t||'.'||c) INTO missing
  FROM required CROSS JOIN LATERAL unnest(columns) c
  WHERE NOT EXISTS (SELECT FROM information_schema.columns a
    WHERE a.table_schema='public' AND a.table_name=t AND a.column_name=c);
  RAISE NOTICE 'Missing Dining prerequisites: %', missing;
  IF missing IS NOT NULL THEN RETURN; END IF;
  SELECT jsonb_build_object(
    'nonfinite_wallets',(SELECT count(*) FROM public.wallets WHERE balance IS NULL
      OR balance IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)),
    'nonfinite_ledger',(SELECT count(*) FROM public.wallet_transactions WHERE amount IS NULL OR balance_after IS NULL
      OR amount IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)
      OR balance_after IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)),
    'blank_reference',(SELECT count(*) FROM public.wallet_transactions WHERE nullif(btrim(reference_key),'') IS NULL),
    'duplicate_reference_groups',(SELECT count(*) FROM (SELECT reference_key FROM public.wallet_transactions
      WHERE reference_key IS NOT NULL GROUP BY reference_key HAVING count(*)>1) duplicates),
    'balance_differs_from_last_ledger',(SELECT count(*) FROM public.wallets w LEFT JOIN LATERAL
      (SELECT balance_after FROM public.wallet_transactions t WHERE t.person=w.person ORDER BY t.id DESC LIMIT 1) latest ON true
      WHERE w.balance IS DISTINCT FROM coalesce(latest.balance_after,0)),
    'invalid_refunds',(SELECT count(*) FROM public.wallet_transactions r LEFT JOIN public.wallet_transactions d
      ON r.reverses_transaction_id=d.id WHERE r.type='reversal' AND (d.type IS DISTINCT FROM 'settlement'
        OR r.person IS DISTINCT FROM d.person OR r.amount IS DISTINCT FROM -d.amount
        OR r.dining_record_id IS DISTINCT FROM d.dining_record_id OR r.transfer_index IS DISTINCT FROM d.transfer_index
        OR r.transfer_from IS DISTINCT FROM d.transfer_from OR r.transfer_to IS DISTINCT FROM d.transfer_to)),
    'active_debit_without_matching_transfer',(SELECT count(*) FROM public.wallet_transactions d
      LEFT JOIN public.dining_records m ON m.id=d.dining_record_id
      LEFT JOIN LATERAL (SELECT m.transfers->d.transfer_index AS t) entry ON true
      WHERE d.type='settlement' AND d.dining_record_id IS NOT NULL AND NOT EXISTS (SELECT FROM public.wallet_transactions r
        WHERE r.type='reversal' AND r.reverses_transaction_id=d.id)
      AND (m.id IS NULL OR d.transfer_index IS NULL OR d.transfer_index<0 OR d.reference_key IS NULL
        OR t->'settled' IS DISTINCT FROM 'true'::jsonb OR t->>'settlement_method' IS DISTINCT FROM 'wallet'
        OR t->>'wallet_transaction_id' IS DISTINCT FROM d.id::text OR t->>'wallet_reference_key' IS DISTINCT FROM d.reference_key
        OR t->>'from' IS DISTINCT FROM d.person OR t->>'from' IS DISTINCT FROM d.transfer_from
        OR t->>'to' IS DISTINCT FROM d.transfer_to OR d.transfer_to NOT IN ('A','S','E','J','P')
        OR d.transfer_to=d.transfer_from OR
        CASE WHEN jsonb_typeof(t->'amount')='number' THEN (t->>'amount')::numeric IS DISTINCT FROM -d.amount ELSE true END
        OR CASE WHEN d.amount IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric) THEN true
          ELSE d.reference_key IS DISTINCT FROM format('wallet-settlement:%s:%s:%s:%s:%s:%s',
            m.id,d.transfer_index,d.transfer_from,d.transfer_to,(-d.amount*100)::bigint,coalesce(t->>'wallet_cycle','0')) END)),
    'wallet_transfer_without_active_debit',(SELECT count(*) FROM public.dining_records m
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(m.transfers)='array'
        THEN m.transfers ELSE '[]'::jsonb END) WITH ORDINALITY a(t,ord)
      WHERE (t->>'settlement_method'='wallet' OR t->>'wallet_transaction_id' IS NOT NULL OR t->>'wallet_reference_key' IS NOT NULL)
        AND NOT EXISTS (SELECT FROM public.wallet_transactions d WHERE d.id::text=t->>'wallet_transaction_id'
          AND d.type='settlement' AND d.dining_record_id=m.id AND d.transfer_index=ord-1
          AND NOT EXISTS (SELECT FROM public.wallet_transactions r WHERE r.reverses_transaction_id=d.id AND r.type='reversal')))
  ) INTO counts;
  RAISE NOTICE 'Dining integrity counts: %', counts;

  IF to_regclass('public.dining_shared_login') IS NULL THEN
    RAISE NOTICE 'Dining shared login binding: schema not installed';
  ELSE
    SELECT jsonb_build_object('configured',(SELECT count(*)=1 FROM public.dining_shared_login)) INTO counts;
    RAISE NOTICE 'Dining shared login binding: %', counts;
  END IF;

  IF to_regclass('public.dining_wallet_manual_compensations') IS NULL THEN
    RAISE NOTICE 'Pre-migration: unresolved orphan settlements = %', (
      SELECT count(*) FROM public.wallet_transactions d
      WHERE d.type='settlement' AND d.dining_record_id IS NULL
        AND NOT EXISTS (SELECT FROM public.wallet_transactions r
          WHERE r.type='reversal' AND r.reverses_transaction_id=d.id));
    RETURN;
  END IF;

  -- The helper and association table are available only after candidate DDL.
  WITH checked AS (
    SELECT c.settlement_id,
      public.dining_valid_manual_compensation(d,a,c.original_record_id)
        AND c.classification='historical_manual_compensation'
        AND c.confirmed_at>=a.created_at AND c.confirmed_at<=c.recorded_at
        AND length(btrim(c.confirmation_reason))>0 AS is_valid
    FROM public.dining_wallet_manual_compensations c
    LEFT JOIN public.wallet_transactions d ON d.id=c.settlement_id
    LEFT JOIN public.wallet_transactions a ON a.id=c.adjustment_id
  ), settlement_states AS (
    SELECT CASE
      WHEN c.settlement_id IS NOT NULL AND c.is_valid IS NOT TRUE THEN 'invalid_compensation_association'
      WHEN c.is_valid THEN 'confirmed_historical_manual_compensation'
      WHEN r.id IS NOT NULL AND public.dining_matching_refund(d,r) THEN 'valid_reversal'
      WHEN r.id IS NOT NULL THEN 'ledger_integrity_mismatch'
      WHEN d.dining_record_id IS NULL THEN 'unresolved_orphan_settlement'
      ELSE 'active_settlement'
    END AS state
    FROM public.wallet_transactions d
    LEFT JOIN public.wallet_transactions r ON r.reverses_transaction_id=d.id
    LEFT JOIN checked c ON c.settlement_id=d.id
    WHERE d.type='settlement'
  )
  SELECT jsonb_build_object(
    'settlements',coalesce((
      SELECT jsonb_object_agg(state,total) FROM (
        SELECT state,count(*) AS total FROM settlement_states GROUP BY state
      ) grouped),'{}'::jsonb),
    'invalid_compensation_associations',(SELECT count(*) FROM checked WHERE is_valid IS NOT TRUE),
    'duplicate_compensation_groups',(SELECT count(*) FROM (
      SELECT settlement_id FROM public.dining_wallet_manual_compensations GROUP BY settlement_id HAVING count(*)>1
      UNION ALL
      SELECT adjustment_id FROM public.dining_wallet_manual_compensations GROUP BY adjustment_id HAVING count(*)>1
    ) duplicates)) INTO counts;
  RAISE NOTICE 'Post-migration Dining settlement classification: %', counts;
END $$;

SELECT c.relname, pg_get_userbyid(c.relowner)=current_user AS is_owner, c.relrowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('dining_records','wallets','wallet_transactions','dining_wallet_manual_compensations','dining_shared_login');

SELECT roles.role_name,c.relname,privileges.privilege,
  has_table_privilege(roles.role_name,c.oid,privileges.privilege) AS effective_table_access,
  has_table_privilege(roles.role_name,c.oid,privileges.privilege||' WITH GRANT OPTION') AS effective_table_grant_option,
  CASE WHEN privileges.privilege IN ('SELECT','INSERT','UPDATE','REFERENCES')
    THEN has_any_column_privilege(roles.role_name,c.oid,privileges.privilege) END AS effective_column_access,
  CASE WHEN privileges.privilege IN ('SELECT','INSERT','UPDATE','REFERENCES')
    THEN has_any_column_privilege(roles.role_name,c.oid,privileges.privilege||' WITH GRANT OPTION') END AS effective_column_grant_option
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN (VALUES ('anon'::name),('authenticated'::name)) roles(role_name)
CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) privileges(privilege)
WHERE n.nspname='public' AND c.relname IN ('dining_records','wallets','wallet_transactions','dining_wallet_manual_compensations','dining_shared_login')
ORDER BY roles.role_name,c.relname,privileges.privilege;

SELECT tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname='public'
  AND tablename IN ('dining_records','wallets','wallet_transactions','dining_shared_login','dining_wallet_manual_compensations')
ORDER BY tablename,policyname;

SELECT signature,to_regprocedure(signature) IS NOT NULL AS exists,
  pg_get_userbyid(p.proowner)=current_user AS is_owner,p.prosecdef AS security_definer,
  has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
  has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
  EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
FROM unnest(ARRAY['public.wallet_apply_change(text,text,numeric,text,text)',
  'public.settle_transfer_with_wallet(bigint,integer,text)','public.reverse_wallet_settlement(bigint,integer,text)',
  'public.set_transfer_cash(bigint,integer,boolean,text)','public.dining_is_shared_member()',
  'public.dining_require_wallet_auth()','auth.uid()','auth.jwt()']) signature
LEFT JOIN pg_proc p ON p.oid=to_regprocedure(signature);

SELECT c.relname,t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal
  AND c.relname IN ('dining_records','wallets','wallet_transactions');
SELECT c.relname,k.conname,k.contype,k.convalidated FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
  AND c.relname IN ('dining_records','wallets','wallet_transactions');
SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public'
  AND tablename IN ('dining_records','wallets','wallet_transactions');
ROLLBACK;
