BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.dining_records
  ADD COLUMN history_revision bigint NOT NULL DEFAULT 0,
  ADD COLUMN settlement_revision bigint NOT NULL DEFAULT 0,
  ADD COLUMN history_finance_open boolean NOT NULL DEFAULT false;

CREATE TABLE public.dining_history_notes (
  record_id bigint PRIMARY KEY REFERENCES public.dining_records(id) ON DELETE CASCADE,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500)
);
ALTER TABLE public.dining_history_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dining_history_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT (record_id,note) ON public.dining_history_notes TO authenticated;
CREATE POLICY dining_history_notes_member ON public.dining_history_notes FOR SELECT TO authenticated
  USING ((SELECT public.dining_is_shared_member()));

CREATE FUNCTION public.dining_history_transfers_open(p_transfers jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN jsonb_typeof(p_transfers) = 'array' THEN NOT EXISTS (
    SELECT FROM jsonb_array_elements(p_transfers) t
    WHERE jsonb_typeof(t) IS DISTINCT FROM 'object'
      OR t->'settled' IS DISTINCT FROM 'false'::jsonb
      OR t->>'settled_at' IS NOT NULL OR t->>'settlement_method' IS NOT NULL
      OR t ?| ARRAY['wallet_transaction_id','wallet_reference_key','wallet_cycle']
  ) ELSE false END
$$;

CREATE FUNCTION public.dining_track_history_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.history_revision := 0;
    NEW.settlement_revision := 0;
    NEW.history_finance_open := public.dining_history_transfers_open(NEW.transfers);
  ELSE
    NEW.history_finance_open := OLD.history_finance_open
      AND public.dining_history_transfers_open(OLD.transfers)
      AND public.dining_history_transfers_open(NEW.transfers);
  END IF;
  RETURN NEW;
END $$;

-- The original direct-insert guard executes first, by trigger name.
CREATE TRIGGER dining_history_edit_guard BEFORE INSERT OR UPDATE OF transfers
ON public.dining_records FOR EACH ROW EXECUTE FUNCTION public.dining_track_history_edit();

CREATE FUNCTION public.dining_history_amount(p_value jsonb)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE v_amount numeric;
BEGIN
  IF jsonb_typeof(p_value) IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'DINING_HISTORY_INVALID_AMOUNT' USING ERRCODE='22023';
  END IF;
  v_amount := (p_value #>> '{}')::numeric;
  IF v_amount < 0 OR v_amount > 999999999999.99 OR v_amount <> round(v_amount,2) THEN
    RAISE EXCEPTION 'DINING_HISTORY_INVALID_AMOUNT' USING ERRCODE='22023';
  END IF;
  RETURN (v_amount*100)::bigint;
END $$;

CREATE FUNCTION public.dining_history_split(p_finance jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
  members constant text[] := ARRAY['A','S','E','J','P'];
  diners text[];
  dues bigint[] := ARRAY[0,0,0,0,0]::bigint[];
  payments bigint[] := ARRAY[0,0,0,0,0]::bigint[];
  nets bigint[] := ARRAY[0,0,0,0,0]::bigint[];
  total bigint;
  side bigint;
  n integer;
  member text;
  idx integer;
  debtor integer;
  creditor integer;
  amount bigint;
  split_mode text := p_finance->>'split_mode';
  pay_mode text := p_finance->>'pay_mode';
  payer text := p_finance->>'payer';
  owed jsonb := '{}';
  paid jsonb := '{}';
  transfers jsonb := '[]';
BEGIN
  IF jsonb_typeof(p_finance) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_finance->'participants') IS DISTINCT FROM 'array'
    OR split_mode IS NULL OR split_mode NOT IN ('average','individual')
    OR pay_mode IS NULL OR pay_mode NOT IN ('single','multi') THEN
    RAISE EXCEPTION 'DINING_HISTORY_INVALID_SPLIT' USING ERRCODE='22023';
  END IF;
  n := jsonb_array_length(p_finance->'participants');
  IF n NOT BETWEEN 1 AND 5 OR EXISTS (
    SELECT FROM jsonb_array_elements(p_finance->'participants') p
    WHERE jsonb_typeof(p) <> 'string' OR NOT (p #>> '{}') = ANY(members)
  ) OR (SELECT count(DISTINCT p) FROM jsonb_array_elements(p_finance->'participants') p) <> n THEN
    RAISE EXCEPTION 'DINING_HISTORY_INVALID_SPLIT' USING ERRCODE='22023';
  END IF;
  SELECT array_agg(p ORDER BY array_position(members,p)) INTO diners
    FROM jsonb_array_elements_text(p_finance->'participants') p;
  total := public.dining_history_amount(p_finance->'total');
  side := public.dining_history_amount(p_finance->'side_dish_total');
  IF side > total THEN RAISE EXCEPTION 'DINING_HISTORY_INVALID_AMOUNT' USING ERRCODE='22023'; END IF;

  IF split_mode='individual' AND (jsonb_typeof(p_finance->'meals') IS DISTINCT FROM 'object'
    OR EXISTS (SELECT FROM jsonb_object_keys(p_finance->'meals') k WHERE NOT k=ANY(diners))) THEN
    RAISE EXCEPTION 'DINING_HISTORY_INVALID_SPLIT' USING ERRCODE='22023';
  END IF;
  FOR i IN 1..n LOOP
    idx := array_position(members,diners[i]);
    IF split_mode='average' THEN
      dues[idx] := (total/(100*n))*100;
    ELSE
      dues[idx] := public.dining_history_amount(p_finance->'meals'->diners[i])
        + side/n + CASE WHEN i<=side%n THEN 1 ELSE 0 END;
    END IF;
  END LOOP;
  IF split_mode='average' THEN dues[1] := dues[1]+total%(100*n); END IF;
  IF (SELECT sum(x) FROM unnest(dues) x) <> total THEN
    RAISE EXCEPTION 'DINING_HISTORY_OWED_TOTAL' USING ERRCODE='22023';
  END IF;

  IF pay_mode='single' THEN
    IF payer IS NULL OR NOT payer=ANY(members) THEN
      RAISE EXCEPTION 'DINING_HISTORY_INVALID_PAYMENT' USING ERRCODE='22023';
    END IF;
    payments[array_position(members,payer)] := total;
    paid := jsonb_build_object(payer,total/100::numeric);
  ELSE
    IF jsonb_typeof(p_finance->'paid') IS DISTINCT FROM 'object'
      OR EXISTS (SELECT FROM jsonb_object_keys(p_finance->'paid') k WHERE NOT k=ANY(members)) THEN
      RAISE EXCEPTION 'DINING_HISTORY_INVALID_PAYMENT' USING ERRCODE='22023';
    END IF;
    FOR i IN 1..5 LOOP
      member := members[i];
      payments[i] := public.dining_history_amount(coalesce(p_finance->'paid'->member,'0'::jsonb));
      IF payments[i] <> 0 THEN paid := paid||jsonb_build_object(member,payments[i]/100::numeric); END IF;
    END LOOP;
  END IF;
  IF (SELECT sum(x) FROM unnest(payments) x) <> total THEN
    RAISE EXCEPTION 'DINING_HISTORY_PAID_TOTAL' USING ERRCODE='22023';
  END IF;

  FOR i IN 1..5 LOOP
    member := members[i];
    IF member=ANY(diners) OR dues[i]>0 THEN owed := owed||jsonb_build_object(member,dues[i]/100::numeric); END IF;
    nets[i] := payments[i]-dues[i];
  END LOOP;
  FOR debtor IN 1..5 LOOP
    FOR creditor IN 1..5 LOOP
      IF nets[debtor] < 0 AND nets[creditor] > 0 THEN
        amount := least(-nets[debtor],nets[creditor]);
        transfers := transfers||jsonb_build_object('from',members[debtor],'to',members[creditor],
          'amount',amount/100::numeric,'settled',false,'settled_at',NULL,'settlement_method',NULL);
        nets[debtor] := nets[debtor]+amount;
        nets[creditor] := nets[creditor]-amount;
      END IF;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('participants',to_jsonb(diners),'total',total/100::numeric,
    'side_dish_total',side/100::numeric,'split_mode',split_mode,'pay_mode',pay_mode,
    'owed',owed,'paid',paid,'transfers',transfers);
END $$;

CREATE FUNCTION public.dining_edit_history(
  p_id bigint,p_revision bigint,p_restaurant text,p_note text,
  p_finance jsonb DEFAULT NULL,p_preview boolean DEFAULT false,p_confirmed_transfers jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_record public.dining_records%ROWTYPE;
  v_terms jsonb;
  v_name text := btrim(p_restaurant);
  v_note text := nullif(btrim(p_note),'');
BEGIN
  PERFORM public.dining_require_wallet_auth();
  IF v_name IS NULL OR char_length(v_name) NOT BETWEEN 1 AND 200 OR char_length(v_note)>500 THEN
    RAISE EXCEPTION 'DINING_HISTORY_INVALID_TEXT' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_record FROM public.dining_records WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR p_revision IS DISTINCT FROM v_record.history_revision THEN
    RAISE EXCEPTION 'DINING_HISTORY_STALE';
  END IF;
  IF p_finance IS NULL THEN
    IF p_preview IS DISTINCT FROM false THEN RAISE EXCEPTION 'DINING_HISTORY_INVALID_SPLIT'; END IF;
    UPDATE public.dining_records SET restaurant=v_name,history_revision=history_revision+1 WHERE id=p_id;
    IF v_note IS NULL THEN
      DELETE FROM public.dining_history_notes WHERE record_id=p_id;
    ELSE
      INSERT INTO public.dining_history_notes VALUES (p_id,v_note)
      ON CONFLICT (record_id) DO UPDATE SET note=excluded.note;
    END IF;
    RETURN jsonb_build_object('saved',true);
  END IF;
  IF NOT v_record.history_finance_open OR NOT public.dining_history_transfers_open(v_record.transfers)
    OR v_record.settlement_status IS DISTINCT FROM public.dining_transfer_status(v_record.transfers)
    OR EXISTS (SELECT FROM public.wallet_transactions WHERE dining_record_id=p_id OR operation_record_id=p_id) THEN
    RAISE EXCEPTION 'DINING_HISTORY_FINANCE_LOCKED';
  END IF;
  v_terms := public.dining_history_split(p_finance);
  IF p_preview IS TRUE THEN RETURN v_terms; END IF;
  IF p_confirmed_transfers IS DISTINCT FROM v_terms->'transfers' THEN
    RAISE EXCEPTION 'DINING_HISTORY_PREVIEW_REQUIRED';
  END IF;
  UPDATE public.dining_records SET restaurant=v_name,
    participants=v_terms->'participants',total=(v_terms->>'total')::numeric,
    side_dish_total=(v_terms->>'side_dish_total')::numeric,split_mode=v_terms->>'split_mode',
    pay_mode=v_terms->>'pay_mode',owed=v_terms->'owed',paid=v_terms->'paid',transfers=v_terms->'transfers',
    settlement_status=public.dining_transfer_status(v_terms->'transfers'),
    history_revision=history_revision+1,settlement_revision=settlement_revision+1 WHERE id=p_id;
  IF v_note IS NULL THEN
    DELETE FROM public.dining_history_notes WHERE record_id=p_id;
  ELSE
    INSERT INTO public.dining_history_notes VALUES (p_id,v_note)
    ON CONFLICT (record_id) DO UPDATE SET note=excluded.note;
  END IF;
  RETURN jsonb_build_object('saved',true);
END $$;

CREATE FUNCTION public.dining_check_settlement_revision(p_id bigint,p_revision bigint)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_revision bigint;
BEGIN
  PERFORM public.dining_require_wallet_auth();
  SELECT settlement_revision INTO v_revision FROM public.dining_records WHERE id=p_id FOR UPDATE;
  -- The original core still decides absent-row behavior, including wallet retry handling.
  IF FOUND AND v_revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'DINING_SETTLEMENT_STALE';
  END IF;
END $$;

ALTER FUNCTION public.set_transfer_cash(bigint,integer,boolean,text) RENAME TO dining_history_cash_core;
REVOKE ALL ON FUNCTION public.dining_history_cash_core(bigint,integer,boolean,text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.dining_cash_at_revision(
  p_dining_record_id bigint,p_transfer_index integer,p_settled boolean,p_revision bigint,p_expected_settled_at text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.dining_check_settlement_revision(p_dining_record_id,p_revision);
  RETURN public.dining_history_cash_core(p_dining_record_id,p_transfer_index,p_settled,p_expected_settled_at);
END $$;

CREATE FUNCTION public.dining_wallet_at_revision(
  p_dining_record_id bigint,p_transfer_index integer,p_reference_key text,p_reverse boolean,p_revision bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.dining_check_settlement_revision(p_dining_record_id,p_revision);
  IF p_reverse IS NULL THEN RAISE EXCEPTION 'invalid wallet operation'; END IF;
  RETURN public.dining_wallet_settlement(p_dining_record_id,p_transfer_index,p_reference_key,p_reverse);
END $$;

-- The old frontend can continue on records whose financial terms have not been edited.
CREATE FUNCTION public.set_transfer_cash(
  p_dining_record_id bigint,p_transfer_index integer,p_settled boolean,p_expected_settled_at text DEFAULT NULL
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.dining_cash_at_revision(p_dining_record_id,p_transfer_index,p_settled,0,p_expected_settled_at)
$$;
CREATE OR REPLACE FUNCTION public.settle_transfer_with_wallet(
  p_dining_record_id bigint,p_transfer_index integer,p_reference_key text
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.dining_wallet_at_revision(p_dining_record_id,p_transfer_index,p_reference_key,false,0)
$$;
CREATE OR REPLACE FUNCTION public.reverse_wallet_settlement(
  p_dining_record_id bigint,p_transfer_index integer,p_reference_key text
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.dining_wallet_at_revision(p_dining_record_id,p_transfer_index,p_reference_key,true,0)
$$;

REVOKE ALL ON FUNCTION public.dining_history_transfers_open(jsonb),public.dining_track_history_edit(),
  public.dining_history_amount(jsonb),public.dining_history_split(jsonb),public.dining_check_settlement_revision(bigint,bigint),
  public.dining_edit_history(bigint,bigint,text,text,jsonb,boolean,jsonb),
  public.dining_cash_at_revision(bigint,integer,boolean,bigint,text),
  public.dining_wallet_at_revision(bigint,integer,text,boolean,bigint),
  public.set_transfer_cash(bigint,integer,boolean,text),
  public.settle_transfer_with_wallet(bigint,integer,text),public.reverse_wallet_settlement(bigint,integer,text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dining_edit_history(bigint,bigint,text,text,jsonb,boolean,jsonb),
  public.dining_cash_at_revision(bigint,integer,boolean,bigint,text),
  public.dining_wallet_at_revision(bigint,integer,text,boolean,bigint),
  public.set_transfer_cash(bigint,integer,boolean,text),
  public.settle_transfer_with_wallet(bigint,integer,text),public.reverse_wallet_settlement(bigint,integer,text)
TO authenticated;

COMMIT;
