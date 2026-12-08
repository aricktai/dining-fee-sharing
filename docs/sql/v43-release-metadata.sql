-- Catalog-only checks for the Dining V4.3 release. See docs/V4.3_ROLLOUT.md.
-- Before migration require shared + pre. After migration require shared + post.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '8s';
SET LOCAL lock_timeout = '2s';
SET LOCAL search_path = pg_catalog;

WITH clients AS (
  SELECT oid, rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('anon','authenticated')
), records AS (
  SELECT oid, relowner, relrowsecurity, relforcerowsecurity
  FROM pg_class WHERE oid = to_regclass('public.dining_records') AND relkind = 'r'
), notes AS (
  SELECT oid, relowner, relrowsecurity, relforcerowsecurity
  FROM pg_class WHERE oid = to_regclass('public.dining_history_notes') AND relkind = 'r'
), expected_functions(signature, phase, client_rpc, is_definer, result, defaults) AS (
  VALUES
    ('public.set_transfer_cash(bigint,integer,boolean,text)', 'shared', true, true, 'jsonb'::regtype, 1),
    ('public.settle_transfer_with_wallet(bigint,integer,text)', 'shared', true, true, 'jsonb'::regtype, 0),
    ('public.reverse_wallet_settlement(bigint,integer,text)', 'shared', true, true, 'jsonb'::regtype, 0),
    ('public.dining_edit_history(bigint,bigint,text,text,jsonb,boolean,jsonb)', 'post', true, true, 'jsonb'::regtype, 3),
    ('public.dining_cash_at_revision(bigint,integer,boolean,bigint,text)', 'post', true, true, 'jsonb'::regtype, 1),
    ('public.dining_wallet_at_revision(bigint,integer,text,boolean,bigint)', 'post', true, true, 'jsonb'::regtype, 0),
    ('public.dining_history_cash_core(bigint,integer,boolean,text)', 'post', false, true, 'jsonb'::regtype, 1),
    ('public.dining_history_transfers_open(jsonb)', 'post', false, false, 'boolean'::regtype, 0),
    ('public.dining_track_history_edit()', 'post', false, true, 'trigger'::regtype, 0),
    ('public.dining_history_amount(jsonb)', 'post', false, false, 'bigint'::regtype, 0),
    ('public.dining_history_split(jsonb)', 'post', false, false, 'jsonb'::regtype, 0),
    ('public.dining_check_settlement_revision(bigint,bigint)', 'post', false, false, 'void'::regtype, 0)
), funcs AS (
  SELECT e.*, p.oid, p.proowner, p.prosecdef, p.prorettype, p.pronargdefaults, p.proconfig
  FROM expected_functions e LEFT JOIN pg_proc p ON p.oid = to_regprocedure(e.signature)
), expected_columns(name, type, initial_value) AS (
  VALUES ('history_revision','bigint'::regtype,'0'), ('settlement_revision','bigint'::regtype,'0'),
         ('history_finance_open','boolean'::regtype,'false')
), revision_columns AS (
  SELECT e.*, a.attnum, a.atttypid, a.attnotnull, pg_get_expr(d.adbin,d.adrelid) AS default_value
  FROM expected_columns e CROSS JOIN records r
  LEFT JOIN pg_attribute a ON a.attrelid=r.oid AND a.attname=e.name AND NOT a.attisdropped
  LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
), checks(phase, gate, pass) AS (
  SELECT 'shared', 'postgresql_17', current_setting('server_version_num')::int / 10000 = 17
  UNION ALL SELECT 'shared', 'client_roles_and_schema_usage', count(*)=2 AND bool_and(
    has_schema_privilege(oid,'public','USAGE') AND NOT (rolsuper OR rolbypassrls)) FROM clients
  UNION ALL SELECT 'shared', 'dining_table_rls_and_effective_grants', EXISTS (
    SELECT FROM records r WHERE r.relrowsecurity AND NOT r.relforcerowsecurity AND
      (SELECT count(*)=2 AND bool_and(has_table_privilege(c.oid,r.oid,'SELECT')
        AND has_table_privilege(c.oid,r.oid,'INSERT') AND has_table_privilege(c.oid,r.oid,'DELETE')=(c.rolname='authenticated')
        AND NOT has_any_column_privilege(c.oid,r.oid,'UPDATE,REFERENCES')
        AND NOT has_table_privilege(c.oid,r.oid,'TRUNCATE,TRIGGER,MAINTAIN')) FROM clients c))
  UNION ALL SELECT 'shared', 'v42_public_favorites_and_dining_dependencies',
    to_regclass('public.wallet_transactions') IS NOT NULL AND to_regclass('public.dining_shared_login') IS NOT NULL
    AND to_regprocedure('public.dining_is_shared_member()') IS NOT NULL
    AND to_regprocedure('public.dining_require_wallet_auth()') IS NOT NULL
    AND to_regprocedure('public.dining_transfer_status(jsonb)') IS NOT NULL
    AND to_regprocedure('public.dining_wallet_settlement(bigint,integer,text,boolean)') IS NOT NULL
    AND EXISTS (SELECT FROM clients c WHERE c.rolname='anon'
      AND has_column_privilege(c.oid,to_regclass('public.dining_shared_favorites'),'name','SELECT'))
  UNION ALL SELECT 'shared', 'existing_dining_write_guards', count(*)=2
    FROM pg_trigger t JOIN records r ON r.oid=t.tgrelid WHERE NOT t.tgisinternal AND t.tgenabled IN ('O','A')
      AND t.tgname IN ('dining_guard_direct_settlement','dining_guard_wallet_delete')
  UNION ALL SELECT 'pre', 'migration_role_owns_dining_objects', EXISTS (
    SELECT FROM records r WHERE pg_get_userbyid(r.relowner)=current_user
      AND has_schema_privilege(current_user,'public','USAGE') AND has_schema_privilege(current_user,'public','CREATE')
      AND (SELECT count(*)=3 AND bool_and(f.oid IS NOT NULL AND f.proowner=r.relowner) FROM funcs f WHERE f.phase='shared'))
  UNION ALL SELECT 'pre', 'v43_objects_unused',
    to_regclass('public.dining_history_notes') IS NULL AND to_regclass('public.dining_history_notes_pkey') IS NULL
    AND NOT EXISTS (SELECT FROM revision_columns WHERE attnum IS NOT NULL)
    AND NOT EXISTS (SELECT FROM pg_trigger t JOIN records r ON r.oid=t.tgrelid WHERE t.tgname='dining_history_edit_guard')
    AND NOT EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN funcs f
      ON p.proname::text=split_part(split_part(f.signature,'(',1),'.',2) WHERE n.nspname='public' AND f.phase='post')
  UNION ALL SELECT 'post', 'revision_columns_types_defaults', count(*)=3 AND bool_and(COALESCE(
    atttypid=type AND attnotnull AND default_value=initial_value,false)) FROM revision_columns
  UNION ALL SELECT 'post', 'history_tracking_trigger', EXISTS (
    SELECT FROM pg_trigger t JOIN records r ON r.oid=t.tgrelid JOIN pg_attribute a ON a.attrelid=r.oid AND a.attname='transfers'
    WHERE t.tgname='dining_history_edit_guard' AND t.tgenabled IN ('O','A') AND t.tgtype=23
      AND t.tgattr::text=a.attnum::text AND t.tgfoid=to_regprocedure('public.dining_track_history_edit()'))
  UNION ALL SELECT 'post', 'notes_rls_foreign_key_and_member_policy', EXISTS (
    SELECT FROM notes n CROSS JOIN records r
    WHERE n.relowner=r.relowner AND n.relrowsecurity AND NOT n.relforcerowsecurity
      AND EXISTS (SELECT FROM pg_constraint c WHERE c.conrelid=n.oid AND c.confrelid=r.oid AND c.contype='f'
        AND c.confdeltype='c' AND c.convalidated
        AND pg_get_constraintdef(c.oid)='FOREIGN KEY (record_id) REFERENCES public.dining_records(id) ON DELETE CASCADE')
      AND (SELECT count(*)=1 AND bool_and(p.polname='dining_history_notes_member' AND p.polcmd='r'
        AND p.polroles=ARRAY(SELECT oid FROM clients WHERE rolname='authenticated')
        AND pg_get_expr(p.polqual,p.polrelid) LIKE '%public.dining_is_shared_member()%')
        FROM pg_policy p WHERE p.polrelid=n.oid))
  UNION ALL SELECT 'post', 'notes_effective_column_grants', EXISTS (
    SELECT FROM notes n WHERE
      (SELECT count(*)=2 AND bool_and(has_column_privilege(c.oid,n.oid,'record_id','SELECT')=(c.rolname='authenticated')
        AND has_column_privilege(c.oid,n.oid,'note','SELECT')=(c.rolname='authenticated')
        AND NOT has_any_column_privilege(c.oid,n.oid,'INSERT,UPDATE,REFERENCES')
        AND NOT has_table_privilege(c.oid,n.oid,'SELECT,DELETE,TRUNCATE,TRIGGER,MAINTAIN')) FROM clients c))
  UNION ALL SELECT f.phase, f.signature, EXISTS (
    SELECT FROM records r WHERE f.oid IS NOT NULL AND f.proowner=r.relowner AND f.prosecdef=f.is_definer
      AND f.prorettype=f.result AND f.pronargdefaults=f.defaults
      AND (SELECT count(*)=2 AND bool_and(has_function_privilege(c.oid,f.oid,'EXECUTE') =
        (f.client_rpc AND c.rolname='authenticated')) FROM clients c)
      AND (f.phase='shared' OR f.proconfig && ARRAY['search_path=pg_catalog','search_path=pg_catalog, pg_temp']))
    FROM funcs f
)
SELECT phase, gate, COALESCE(pass,false) AS pass FROM checks
ORDER BY CASE phase WHEN 'shared' THEN 0 WHEN 'pre' THEN 1 ELSE 2 END, gate;
ROLLBACK;
