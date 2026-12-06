CREATE SCHEMA dining_test;
GRANT USAGE ON SCHEMA dining_test TO anon, authenticated, dining_no_grants;

CREATE FUNCTION dining_test.ok(condition boolean, explanation text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF condition IS DISTINCT FROM true THEN RAISE EXCEPTION '%', explanation; END IF;
END $$;

-- Catch a real SQL failure in a savepoint and check SQLSTATE or message.
CREATE FUNCTION dining_test.reject(statement text, expected_state text, expected_message text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF (expected_state IS NULL OR SQLSTATE = expected_state)
        AND (expected_message IS NULL OR SQLERRM LIKE '%' || expected_message || '%') THEN
      RETURN;
    END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Unexpected success (%): %', coalesce(expected_state, expected_message), statement;
END $$;

-- Each named case runs in a subtransaction and leaves no rows or role settings.
CREATE FUNCTION dining_test.run_case(name text, body text, characterization boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE body;
    RAISE SQLSTATE 'DT001' USING MESSAGE = 'finished test case';
  EXCEPTION WHEN SQLSTATE 'DT001' THEN
    RETURN jsonb_build_object('name',name,'status','PASS','characterization',characterization);
  WHEN OTHERS THEN
    RETURN jsonb_build_object('name',name,'status','FAIL','detail',SQLSTATE || ' ' || SQLERRM,
                              'characterization',characterization);
  END;
END $$;

CREATE FUNCTION dining_test.balance(member text) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT balance FROM public.wallets WHERE person=member
$$;

CREATE FUNCTION dining_test.seed_meal(record_id bigint, entries jsonb, state text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO public.dining_records(id,total,transfers,settlement_status)
    VALUES (record_id,400,entries,state)
$$;
REVOKE ALL ON FUNCTION dining_test.seed_meal(bigint,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION dining_test.seed_meal(bigint,jsonb,text) TO authenticated;

CREATE FUNCTION dining_test.snapshot(record_id bigint) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'wallets',(SELECT jsonb_object_agg(person,to_jsonb(w)) FROM public.wallets AS w),
    'ledger',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.wallet_transactions AS t),
    'meal',(SELECT to_jsonb(r) FROM public.dining_records AS r WHERE id=record_id))
$$;

CREATE FUNCTION dining_test.inject_fault() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fault text := current_setting('dining_test.fault',true);
BEGIN
  IF fault = 'ledger' AND TG_TABLE_NAME = 'wallet_transactions' THEN
    PERFORM dining_test.ok((SELECT balance FROM public.wallets WHERE person=NEW.person)=NEW.balance_after,
      'wallet update must be visible before the injected ledger failure');
    RAISE EXCEPTION 'injected ledger failure' USING ERRCODE='DT002';
  END IF;
  IF fault = 'unique collision' AND TG_TABLE_NAME = 'wallet_transactions' THEN
    PERFORM dining_test.ok((SELECT balance FROM public.wallets WHERE person=NEW.person)=NEW.balance_after,
      'wallet update must be visible before the real index conflict');
    NEW.reference_key := 'reserved-reference';
  END IF;
  IF fault IN ('settlement update','reversal update') AND TG_TABLE_NAME = 'dining_records' THEN
    PERFORM dining_test.ok(EXISTS (
      SELECT 1 FROM public.wallet_transactions
      WHERE dining_record_id=NEW.id AND reference_key='fault:' || fault
    ),'ledger insert must be visible before the injected record failure');
    RAISE EXCEPTION 'injected record failure' USING ERRCODE='DT002';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER dining_test_ledger_fault BEFORE INSERT ON public.wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION dining_test.inject_fault();
CREATE TRIGGER dining_test_record_fault BEFORE UPDATE ON public.dining_records
  FOR EACH ROW EXECUTE FUNCTION dining_test.inject_fault();
