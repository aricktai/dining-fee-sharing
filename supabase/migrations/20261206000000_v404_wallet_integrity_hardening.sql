BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT FROM pg_class WHERE oid='public.dining_records'::regclass
      AND pg_get_userbyid(relowner)<>current_user
  ) OR EXISTS (
    SELECT FROM pg_proc WHERE oid IN (
      'public.wallet_apply_change(text,text,numeric,text,text)'::regprocedure,
      'public.settle_transfer_with_wallet(bigint,integer,text)'::regprocedure,
      'public.reverse_wallet_settlement(bigint,integer,text)'::regprocedure)
      AND pg_get_userbyid(proowner)<>current_user
  ) THEN RAISE EXCEPTION 'Dining migration must run as the existing dining table and RPC owner'; END IF;
END $$;

-- Preserve each new operation's record identity even after the existing FK clears.
ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS operation_record_id bigint,
  ADD COLUMN IF NOT EXISTS wallet_generation integer;

-- Empty by default. Only the Dining administrator binds the existing shared login.
CREATE TABLE IF NOT EXISTS public.dining_shared_login (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  subject uuid NOT NULL
);
ALTER TABLE public.dining_shared_login ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dining_shared_login FROM PUBLIC, anon, authenticated;

-- RLS callers may ask only whether their own verified identity is a member.
CREATE OR REPLACE FUNCTION public.dining_is_shared_member()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_subject uuid;
BEGIN
  IF auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
    OR auth.jwt()->'is_anonymous' IS DISTINCT FROM 'false'::jsonb THEN
    RETURN false;
  END IF;
  v_subject := auth.uid();
  RETURN EXISTS (SELECT FROM public.dining_shared_login WHERE singleton AND subject=v_subject);
EXCEPTION WHEN invalid_text_representation THEN
  RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.dining_is_shared_member() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dining_is_shared_member() TO authenticated;

CREATE OR REPLACE FUNCTION public.dining_require_wallet_auth()
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT public.dining_is_shared_member() THEN
    RAISE EXCEPTION 'authentication required for Dining membership' USING ERRCODE='42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.dining_finite_amount(p_amount numeric)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_amount IS NOT NULL AND p_amount NOT IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)
$$;

CREATE OR REPLACE FUNCTION public.dining_transfer_status(p_transfers jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(*)=0 THEN 'not_required'
    WHEN bool_or(jsonb_typeof(t->'settled') IS DISTINCT FROM 'boolean') THEN 'unknown'
    WHEN bool_and(t->'settled'='true'::jsonb) THEN 'settled'
    WHEN bool_or(t->'settled'='true'::jsonb) THEN 'partial'
    ELSE 'unsettled' END
  FROM jsonb_array_elements(p_transfers) t
$$;

CREATE OR REPLACE FUNCTION public.dining_validate_transfer(p_transfer jsonb)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_amount numeric;
BEGIN
  IF jsonb_typeof(p_transfer) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_transfer->'from') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_transfer->'to') IS DISTINCT FROM 'string'
    OR p_transfer->>'from' NOT IN ('A','S','E','J','P')
    OR p_transfer->>'to' NOT IN ('A','S','E','J','P')
    OR p_transfer->>'from'=p_transfer->>'to'
    OR (p_transfer ? 'settled' AND jsonb_typeof(p_transfer->'settled') <> 'boolean')
    OR (p_transfer ? 'wallet_cycle' AND
        (jsonb_typeof(p_transfer->'wallet_cycle') <> 'number'
         OR p_transfer->>'wallet_cycle' !~ '^(0|[1-9][0-9]{0,9})$')) THEN
    RAISE EXCEPTION 'invalid transfer';
  END IF;
  v_amount := (p_transfer->>'amount')::numeric;
  IF NOT public.dining_finite_amount(v_amount) OR v_amount<=0
    OR v_amount>999999999999.99 OR round(v_amount,2)<>v_amount
    OR jsonb_typeof(p_transfer->'amount') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'invalid transfer amount';
  END IF;
  RETURN v_amount;
END $$;

CREATE OR REPLACE FUNCTION public.dining_write_settlement(
  p_record_id bigint, p_index integer, p_transfers jsonb, p_transfer jsonb
) RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_transfers jsonb;
  v_status text;
BEGIN
  -- Only initialize transfers that lack legacy tracking, preserving all existing fields.
  SELECT jsonb_agg(
    CASE WHEN jsonb_typeof(t)='object' AND NOT t ? 'settled' THEN
      jsonb_build_object('settled',false,'settled_at',null,'settlement_method',null)||t ELSE t END
    ORDER BY ord)
  INTO v_transfers FROM jsonb_array_elements(p_transfers) WITH ORDINALITY a(t,ord);
  v_transfers := jsonb_set(v_transfers, ARRAY[p_index::text],p_transfer,false);
  v_status := public.dining_transfer_status(v_transfers);
  UPDATE public.dining_records SET transfers=v_transfers, settlement_status=v_status WHERE id=p_record_id;
  RETURN jsonb_build_object('transfers',v_transfers,'settlement_status',v_status);
END $$;

CREATE OR REPLACE FUNCTION public.dining_lock_transfer(p_id bigint,p_index integer)
RETURNS public.dining_records LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_record public.dining_records%ROWTYPE;
BEGIN
  IF p_index IS NULL OR p_index<0 THEN RAISE EXCEPTION 'invalid transfer index'; END IF;
  SELECT * INTO v_record FROM public.dining_records WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF jsonb_typeof(v_record.transfers) IS DISTINCT FROM 'array'
    OR p_index>=jsonb_array_length(v_record.transfers) THEN RAISE EXCEPTION 'transfer not found'; END IF;
  RETURN v_record;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_apply_change(
  p_person text,p_type text,p_amount numeric,p_note text,p_reference_key text
) RETURNS public.wallet_transactions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_balance numeric;
  v_note text := nullif(btrim(p_note),'');
  v_tx public.wallet_transactions%ROWTYPE;
BEGIN
  PERFORM public.dining_require_wallet_auth();
  IF p_person IS NULL THEN RAISE EXCEPTION 'wallet not found'; END IF;
  IF p_person NOT IN ('A','S','E','J','P') THEN RAISE EXCEPTION 'invalid wallet person'; END IF;
  IF p_type IS NULL THEN RAISE EXCEPTION 'invalid wallet operation' USING ERRCODE='23502'; END IF;
  IF p_type NOT IN ('topup','adjustment') THEN RAISE EXCEPTION 'invalid wallet operation'; END IF;
  IF p_amount IS NOT NULL AND
    (NOT public.dining_finite_amount(p_amount) OR abs(p_amount)>999999999999.99) THEN
    RAISE EXCEPTION 'amount must be finite and within wallet range' USING ERRCODE='22003';
  END IF;
  IF p_amount IS NULL OR p_amount=0 OR round(p_amount,2)<>p_amount THEN
    RAISE EXCEPTION 'amount must be a non-zero value with at most 2 decimals';
  END IF;
  IF p_type='topup' AND p_amount<0 THEN RAISE EXCEPTION 'topup must be positive'; END IF;
  IF p_type='adjustment' AND v_note IS NULL THEN RAISE EXCEPTION 'adjustment note is required'; END IF;
  IF nullif(btrim(p_reference_key),'') IS NULL THEN RAISE EXCEPTION 'reference key is required'; END IF;

  SELECT balance INTO STRICT v_balance FROM public.wallets WHERE person=p_person FOR UPDATE;
  SELECT * INTO v_tx FROM public.wallet_transactions WHERE reference_key=p_reference_key;
  IF NOT FOUND THEN
    BEGIN
      IF NOT public.dining_finite_amount(v_balance) THEN RAISE EXCEPTION 'invalid stored wallet balance'; END IF;
      UPDATE public.wallets SET balance=balance+p_amount,updated_at=now()
        WHERE person=p_person RETURNING balance INTO v_balance;
      INSERT INTO public.wallet_transactions(person,type,amount,balance_after,note,reference_key)
        VALUES(p_person,p_type,p_amount,v_balance,v_note,p_reference_key) RETURNING * INTO v_tx;
    EXCEPTION WHEN unique_violation THEN
      SELECT * INTO v_tx FROM public.wallet_transactions WHERE reference_key=p_reference_key;
      IF NOT FOUND THEN RAISE; END IF;
    END;
  END IF;
  IF v_tx.person IS DISTINCT FROM p_person OR v_tx.type IS DISTINCT FROM p_type
    OR v_tx.amount IS DISTINCT FROM p_amount OR v_tx.note IS DISTINCT FROM v_note
    OR v_tx.dining_record_id IS NOT NULL OR v_tx.operation_record_id IS NOT NULL
    OR v_tx.transfer_index IS NOT NULL OR v_tx.transfer_from IS NOT NULL OR v_tx.transfer_to IS NOT NULL
    OR v_tx.wallet_generation IS NOT NULL OR v_tx.reverses_transaction_id IS NOT NULL THEN
    RAISE EXCEPTION 'reference key conflict';
  END IF;
  RETURN v_tx;
END $$;

CREATE OR REPLACE FUNCTION public.dining_matching_refund(
  p_source public.wallet_transactions,p_refund public.wallet_transactions
) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(p_source.type='settlement' AND p_refund.type='reversal'
    AND p_source.id=p_refund.reverses_transaction_id AND p_source.person=p_refund.person
    AND public.dining_finite_amount(p_source.amount) AND p_source.amount<0
    AND p_refund.amount=-p_source.amount
    AND p_source.dining_record_id IS NOT DISTINCT FROM p_refund.dining_record_id
    AND (coalesce(p_refund.operation_record_id,p_refund.dining_record_id)
        IS NOT DISTINCT FROM coalesce(p_source.operation_record_id,p_source.dining_record_id)
      OR (p_source.wallet_generation IS NULL AND p_source.dining_record_id IS NULL
        AND p_refund.dining_record_id IS NULL AND p_refund.operation_record_id IS NOT NULL
        AND p_source.reference_key=format('wallet-settlement:%s:%s:%s:%s:%s:%s',
          p_refund.operation_record_id,p_source.transfer_index,p_source.transfer_from,
          p_source.transfer_to,(-p_source.amount*100)::bigint,p_refund.wallet_generation)))
    AND p_source.transfer_index=p_refund.transfer_index
    AND p_source.transfer_from=p_refund.transfer_from AND p_source.transfer_to=p_refund.transfer_to
    AND (p_source.wallet_generation IS NULL OR p_source.wallet_generation=p_refund.wallet_generation),false)
$$;

CREATE OR REPLACE FUNCTION public.dining_outstanding_wallet(p_id bigint,p_index integer)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM public.wallet_transactions debit
    WHERE (debit.dining_record_id=p_id OR debit.operation_record_id=p_id) AND debit.type='settlement'
      AND (p_index IS NULL OR debit.transfer_index=p_index OR debit.transfer_index IS NULL)
      AND NOT EXISTS (SELECT FROM public.wallet_transactions credit
        WHERE credit.reverses_transaction_id=debit.id AND public.dining_matching_refund(debit,credit))
  )
$$;

CREATE TABLE IF NOT EXISTS public.dining_wallet_manual_compensations (
  settlement_id bigint PRIMARY KEY REFERENCES public.wallet_transactions(id) ON DELETE RESTRICT,
  adjustment_id bigint NOT NULL UNIQUE REFERENCES public.wallet_transactions(id) ON DELETE RESTRICT,
  original_record_id bigint NOT NULL CHECK (original_record_id > 0),
  classification text NOT NULL DEFAULT 'historical_manual_compensation'
    CHECK (classification = 'historical_manual_compensation'),
  confirmation_reason text NOT NULL CHECK (length(btrim(confirmation_reason)) > 0),
  confirmed_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_by name NOT NULL DEFAULT current_user,
  CHECK (settlement_id <> adjustment_id)
);

ALTER TABLE public.dining_wallet_manual_compensations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dining_wallet_manual_compensations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.dining_valid_manual_compensation(
  p_debit public.wallet_transactions,p_credit public.wallet_transactions,p_record_id bigint
) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(p_record_id>0 AND p_debit.type='settlement' AND p_credit.type='adjustment'
    AND p_debit.person=p_credit.person AND p_debit.person=p_debit.transfer_from
    AND p_debit.transfer_to IN ('A','S','E','J','P') AND p_debit.transfer_to<>p_debit.person
    AND p_debit.transfer_index>=0
    AND public.dining_finite_amount(p_debit.amount) AND p_debit.amount<0
    AND public.dining_finite_amount(p_credit.amount) AND p_credit.amount>0
    AND p_credit.amount=-p_debit.amount AND p_credit.created_at>=p_debit.created_at
    AND p_credit.dining_record_id IS NULL AND p_credit.operation_record_id IS NULL
    AND p_credit.transfer_index IS NULL AND p_credit.transfer_from IS NULL AND p_credit.transfer_to IS NULL
    AND p_credit.wallet_generation IS NULL AND p_credit.reverses_transaction_id IS NULL
    AND p_debit.dining_record_id IS NULL AND p_debit.reverses_transaction_id IS NULL
    AND (p_debit.operation_record_id IS NULL OR p_debit.operation_record_id=p_record_id)
    AND (p_debit.wallet_generation IS NULL OR p_debit.wallet_generation::text=split_part(p_debit.reference_key,':',7))
    AND p_debit.reference_key=format('wallet-settlement:%s:%s:%s:%s:%s:%s',
      p_record_id,p_debit.transfer_index,p_debit.transfer_from,p_debit.transfer_to,
      CASE WHEN public.dining_finite_amount(p_debit.amount) THEN (-p_debit.amount*100)::bigint END,
      substring(split_part(p_debit.reference_key,':',7) from '^(0|[1-9][0-9]{0,9})$'))
    AND split_part(p_debit.reference_key,':',7) ~ '^(0|[1-9][0-9]{0,9})$'
    AND NOT EXISTS (SELECT FROM public.dining_records WHERE id=p_record_id)
    AND NOT EXISTS (SELECT FROM public.wallet_transactions WHERE reverses_transaction_id=p_debit.id),false)
$$;

CREATE OR REPLACE FUNCTION public.dining_check_manual_compensation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_debit public.wallet_transactions%ROWTYPE;
  v_credit public.wallet_transactions%ROWTYPE;
BEGIN
  -- Lock the original settlement in the same way as the normal reversal.
  SELECT * INTO STRICT v_debit FROM public.wallet_transactions WHERE id=NEW.settlement_id FOR UPDATE;
  SELECT * INTO STRICT v_credit FROM public.wallet_transactions WHERE id=NEW.adjustment_id FOR KEY SHARE;
  IF NOT public.dining_valid_manual_compensation(v_debit,v_credit,NEW.original_record_id)
    OR NEW.confirmed_at<v_credit.created_at OR NEW.confirmed_at>clock_timestamp() THEN
    RAISE EXCEPTION 'invalid historical manual compensation';
  END IF;
  NEW.recorded_at := clock_timestamp();
  NEW.recorded_by := current_user;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS dining_check_manual_compensation ON public.dining_wallet_manual_compensations;
CREATE TRIGGER dining_check_manual_compensation BEFORE INSERT OR UPDATE ON public.dining_wallet_manual_compensations
  FOR EACH ROW EXECUTE FUNCTION public.dining_check_manual_compensation();

REVOKE ALL ON FUNCTION public.dining_check_manual_compensation(),
  public.dining_valid_manual_compensation(public.wallet_transactions,public.wallet_transactions,bigint)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.dining_wallet_settlement(
  p_id bigint,p_index integer,p_key text,p_reversal boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_record public.dining_records%ROWTYPE;
  v_transfer jsonb;
  v_source public.wallet_transactions%ROWTYPE;
  v_tx public.wallet_transactions%ROWTYPE;
  v_person text;
  v_to text;
  v_amount numeric;
  v_balance numeric;
  v_delta numeric;
  v_cycle integer;
  v_type text := CASE WHEN p_reversal THEN 'reversal' ELSE 'settlement' END;
  v_expected text;
BEGIN
  PERFORM public.dining_require_wallet_auth();
  IF nullif(btrim(p_key),'') IS NULL THEN RAISE EXCEPTION 'reference key is required'; END IF;
  v_record := public.dining_lock_transfer(p_id,p_index);
  SELECT * INTO v_tx FROM public.wallet_transactions WHERE reference_key=p_key;
  IF FOUND THEN
    IF v_tx.type IS DISTINCT FROM v_type
      OR coalesce(v_tx.operation_record_id,v_tx.dining_record_id) IS DISTINCT FROM p_id
      OR v_tx.transfer_index IS DISTINCT FROM p_index
      OR (v_record.id IS NULL AND v_tx.operation_record_id IS NULL)
      OR NOT public.dining_finite_amount(v_tx.amount) THEN
      RAISE EXCEPTION 'reference key conflict';
    END IF;
    IF v_record.id IS NOT NULL THEN
      v_transfer := v_record.transfers->p_index;
      v_amount := public.dining_validate_transfer(v_transfer);
      v_cycle := coalesce((v_transfer->>'wallet_cycle')::integer,0);
      IF v_tx.person IS DISTINCT FROM v_transfer->>'from'
        OR v_tx.transfer_from IS DISTINCT FROM v_transfer->>'from'
        OR v_tx.transfer_to IS DISTINCT FROM v_transfer->>'to'
        OR v_tx.amount IS DISTINCT FROM (CASE WHEN p_reversal THEN v_amount ELSE -v_amount END)
        OR v_tx.wallet_generation>v_cycle THEN RAISE EXCEPTION 'reference key conflict'; END IF;
    END IF;
    IF p_reversal THEN
      SELECT * INTO v_source FROM public.wallet_transactions WHERE id=v_tx.reverses_transaction_id;
      IF NOT public.dining_matching_refund(v_source,v_tx)
        OR (p_key LIKE 'wallet-reversal:%' AND p_key IS DISTINCT FROM 'wallet-reversal:'||v_source.id)
      THEN RAISE EXCEPTION 'reference key conflict'; END IF;
    ELSE
      IF v_tx.reverses_transaction_id IS NOT NULL OR v_tx.amount>=0
        OR (p_key LIKE 'wallet-settlement:%' AND v_tx.wallet_generation IS NOT NULL AND
          p_key IS DISTINCT FROM format('wallet-settlement:%s:%s:%s:%s:%s:%s',p_id,p_index,
            v_tx.transfer_from,v_tx.transfer_to,(-v_tx.amount*100)::bigint,v_tx.wallet_generation))
        OR (v_record.id IS NOT NULL AND v_transfer->>'wallet_transaction_id' IS DISTINCT FROM v_tx.id::text
          AND NOT EXISTS (SELECT FROM public.wallet_transactions credit
            WHERE credit.reverses_transaction_id=v_tx.id AND public.dining_matching_refund(v_tx,credit))) THEN
        RAISE EXCEPTION 'reference key conflict';
      END IF;
    END IF;
    RETURN jsonb_build_object('already_processed',true,'transaction',to_jsonb(v_tx));
  END IF;

  IF v_record.id IS NULL THEN RAISE EXCEPTION 'dining record not found'; END IF;
  v_transfer := v_record.transfers->p_index;
  v_amount := public.dining_validate_transfer(v_transfer);
  v_person := v_transfer->>'from';
  v_to := v_transfer->>'to';
  v_cycle := coalesce((v_transfer->>'wallet_cycle')::integer,0);
  IF p_reversal THEN
    IF v_transfer->>'settlement_method' IS DISTINCT FROM 'wallet'
      OR v_transfer->'settled' IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'transfer is not wallet-settled';
    END IF;
    SELECT * INTO v_source FROM public.wallet_transactions
      WHERE id=(v_transfer->>'wallet_transaction_id')::bigint AND type='settlement' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'wallet settlement transaction not found'; END IF;
    IF EXISTS (SELECT FROM public.dining_wallet_manual_compensations WHERE settlement_id=v_source.id) THEN
      RAISE EXCEPTION 'wallet settlement already manually compensated';
    END IF;
    v_expected := format('wallet-settlement:%s:%s:%s:%s:%s:%s',
      p_id,p_index,v_person,v_to,(v_amount*100)::bigint,v_cycle);
    IF v_source.person IS DISTINCT FROM v_person OR v_source.dining_record_id IS DISTINCT FROM p_id
      OR v_source.transfer_index IS DISTINCT FROM p_index OR v_source.transfer_from IS DISTINCT FROM v_person
      OR v_source.transfer_to IS DISTINCT FROM v_to OR v_source.amount IS DISTINCT FROM -v_amount
      OR v_source.reference_key IS NULL
      OR v_source.reference_key IS DISTINCT FROM v_transfer->>'wallet_reference_key'
      OR (v_source.wallet_generation IS NULL AND v_source.reference_key IS DISTINCT FROM v_expected)
      OR (v_source.wallet_generation IS NOT NULL AND
         (v_source.wallet_generation<>v_cycle OR v_source.operation_record_id IS DISTINCT FROM p_id))
      OR EXISTS (SELECT FROM public.wallet_transactions WHERE reverses_transaction_id=v_source.id) THEN
      RAISE EXCEPTION 'wallet settlement source integrity conflict';
    END IF;
    v_expected := 'wallet-reversal:'||v_source.id;
    v_delta := v_amount;
  ELSE
    IF v_transfer->'settled'='true'::jsonb THEN RAISE EXCEPTION 'transfer is already settled'; END IF;
    IF v_transfer->>'settlement_method' IS NOT NULL OR v_transfer->>'wallet_transaction_id' IS NOT NULL
      OR v_transfer->>'wallet_reference_key' IS NOT NULL OR public.dining_outstanding_wallet(p_id,p_index) THEN
      RAISE EXCEPTION 'wallet settlement source integrity conflict';
    END IF;
    v_expected := format('wallet-settlement:%s:%s:%s:%s:%s:%s',
      p_id,p_index,v_person,v_to,(v_amount*100)::bigint,v_cycle);
    v_delta := -v_amount;
  END IF;
  IF (p_key LIKE 'wallet-settlement:%' OR p_key LIKE 'wallet-reversal:%')
    AND p_key IS DISTINCT FROM v_expected THEN RAISE EXCEPTION 'reference key conflict'; END IF;
  SELECT balance INTO STRICT v_balance FROM public.wallets WHERE person=v_person FOR UPDATE;
  IF NOT public.dining_finite_amount(v_balance) THEN RAISE EXCEPTION 'invalid stored wallet balance'; END IF;
  UPDATE public.wallets SET balance=balance+v_delta,updated_at=now()
    WHERE person=v_person RETURNING balance INTO v_balance;
  INSERT INTO public.wallet_transactions(person,type,amount,balance_after,dining_record_id,operation_record_id,
      transfer_index,transfer_from,transfer_to,note,reference_key,reverses_transaction_id,wallet_generation)
    VALUES(v_person,v_type,v_delta,v_balance,p_id,p_id,p_index,v_person,v_to,
      CASE WHEN p_reversal THEN '撤銷餐費錢包結清' ELSE '餐費錢包結清' END,p_key,v_source.id,v_cycle)
    RETURNING * INTO v_tx;
  IF p_reversal THEN
    v_transfer := (v_transfer-'wallet_transaction_id'-'wallet_reference_key')||
      jsonb_build_object('settled',false,'settled_at',null,'settlement_method',null,'wallet_cycle',v_cycle+1);
  ELSE
    v_transfer := v_transfer||jsonb_build_object('settled',true,'settled_at',v_tx.created_at,
      'settlement_method','wallet','wallet_transaction_id',v_tx.id,'wallet_reference_key',p_key);
  END IF;
  RETURN public.dining_write_settlement(p_id,p_index,v_record.transfers,v_transfer)||
    jsonb_build_object('already_processed',false,'balance',v_balance,'transaction',to_jsonb(v_tx));
EXCEPTION WHEN unique_violation THEN
  -- The entire function's writes have rolled back. Same-row requests already
  -- serialize on the meal lock. A key found here belongs to a competing scope.
  IF EXISTS (SELECT FROM public.wallet_transactions WHERE reference_key=p_key) THEN
    RAISE EXCEPTION 'reference key conflict';
  END IF;
  RAISE;
END $$;

CREATE OR REPLACE FUNCTION public.settle_transfer_with_wallet(
  p_dining_record_id bigint,p_transfer_index integer,p_reference_key text
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.dining_wallet_settlement(p_dining_record_id,p_transfer_index,p_reference_key,false)
$$;

CREATE OR REPLACE FUNCTION public.reverse_wallet_settlement(
  p_dining_record_id bigint,p_transfer_index integer,p_reference_key text
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.dining_wallet_settlement(p_dining_record_id,p_transfer_index,p_reference_key,true)
$$;

CREATE OR REPLACE FUNCTION public.set_transfer_cash(
  p_dining_record_id bigint,p_transfer_index integer,p_settled boolean,p_expected_settled_at text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_record public.dining_records%ROWTYPE;
  v_transfer jsonb;
  v_method text;
  v_settled boolean;
BEGIN
  PERFORM public.dining_require_wallet_auth();
  IF p_settled IS NULL THEN RAISE EXCEPTION 'invalid cash operation'; END IF;
  v_record := public.dining_lock_transfer(p_dining_record_id,p_transfer_index);
  IF v_record.id IS NULL THEN RAISE EXCEPTION 'dining record not found'; END IF;
  v_transfer := v_record.transfers->p_transfer_index;
  PERFORM public.dining_validate_transfer(v_transfer);
  v_method := v_transfer->>'settlement_method';
  v_settled := coalesce(v_transfer->'settled'='true'::jsonb,false);
  IF v_method='wallet' OR v_transfer->>'wallet_transaction_id' IS NOT NULL
    OR v_transfer->>'wallet_reference_key' IS NOT NULL
    OR public.dining_outstanding_wallet(p_dining_record_id,p_transfer_index) THEN
    RAISE EXCEPTION 'wallet settlement must be reversed before cash operation';
  END IF;
  IF p_settled AND v_settled AND v_method='cash' THEN
    RETURN jsonb_build_object('already_processed',true);
  END IF;
  IF p_settled AND (v_settled OR v_method IS NOT NULL) THEN
    RAISE EXCEPTION 'transfer is already settled';
  END IF;
  IF NOT p_settled AND (NOT v_settled OR coalesce(v_method,'cash')<>'cash'
    OR (v_transfer->>'settled_at') IS DISTINCT FROM p_expected_settled_at) THEN
    RAISE EXCEPTION 'cash settlement has changed';
  END IF;
  v_transfer := v_transfer||jsonb_build_object('settled',p_settled,
    'settlement_method',CASE WHEN p_settled THEN 'cash' END,
    'settled_at',CASE WHEN p_settled THEN clock_timestamp() END);
  RETURN public.dining_write_settlement(p_dining_record_id,p_transfer_index,v_record.transfers,v_transfer);
END $$;

CREATE OR REPLACE FUNCTION public.dining_guard_direct_settlement()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- The SQL role executing the write, never a client-set session flag.
  IF current_user=pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid=TG_RELID)) THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.transfers IS DISTINCT FROM OLD.transfers
      OR NEW.settlement_status IS DISTINCT FROM OLD.settlement_status THEN
      RAISE EXCEPTION 'use settlement RPC; refresh Dining Record';
    END IF;
  ELSE
    IF jsonb_typeof(NEW.transfers) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'new records require a transfer array';
    END IF;
    IF EXISTS (
      SELECT FROM jsonb_array_elements(NEW.transfers) t
      WHERE jsonb_typeof(t)<>'object' OR t->'settled' IS DISTINCT FROM 'false'::jsonb
        OR t->>'settled_at' IS NOT NULL OR t->>'settlement_method' IS NOT NULL
        OR t ?| ARRAY['wallet_transaction_id','wallet_reference_key','wallet_cycle']
    ) THEN
      RAISE EXCEPTION 'new records cannot include settled transfers';
    END IF;
    IF NEW.settlement_status='unknown' THEN
      NEW.settlement_status := CASE WHEN NEW.transfers='[]'::jsonb THEN 'not_required' ELSE 'unsettled' END;
    ELSIF NEW.settlement_status IS DISTINCT FROM
      (CASE WHEN NEW.transfers='[]'::jsonb THEN 'not_required' ELSE 'unsettled' END) THEN
      RAISE EXCEPTION 'inconsistent settlement status for new record';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.dining_guard_wallet_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.dining_outstanding_wallet(OLD.id,NULL) OR EXISTS (
    SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(OLD.transfers)='array'
      THEN OLD.transfers ELSE '[]'::jsonb END) t
    WHERE t->>'settlement_method'='wallet' OR t->>'wallet_transaction_id' IS NOT NULL
       OR t->>'wallet_reference_key' IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'dining_wallet_delete_blocked: reverse wallet settlements before deleting';
  END IF;
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS dining_guard_direct_settlement ON public.dining_records;
CREATE TRIGGER dining_guard_direct_settlement BEFORE INSERT OR UPDATE ON public.dining_records
  FOR EACH ROW EXECUTE FUNCTION public.dining_guard_direct_settlement();
DROP TRIGGER IF EXISTS dining_guard_wallet_delete ON public.dining_records;
CREATE TRIGGER dining_guard_wallet_delete BEFORE DELETE ON public.dining_records
  FOR EACH ROW EXECUTE FUNCTION public.dining_guard_wallet_delete();

REVOKE ALL ON FUNCTION public.dining_require_wallet_auth(), public.dining_finite_amount(numeric),
  public.dining_transfer_status(jsonb), public.dining_validate_transfer(jsonb),
  public.dining_write_settlement(bigint,integer,jsonb,jsonb), public.dining_lock_transfer(bigint,integer),
  public.dining_matching_refund(public.wallet_transactions,public.wallet_transactions),
  public.dining_outstanding_wallet(bigint,integer), public.dining_wallet_settlement(bigint,integer,text,boolean),
  public.dining_guard_direct_settlement(), public.dining_guard_wallet_delete()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wallet_apply_change(text,text,numeric,text,text),
  public.settle_transfer_with_wallet(bigint,integer,text), public.reverse_wallet_settlement(bigint,integer,text),
  public.set_transfer_cash(bigint,integer,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_apply_change(text,text,numeric,text,text),
  public.settle_transfer_with_wallet(bigint,integer,text), public.reverse_wallet_settlement(bigint,integer,text),
  public.set_transfer_cash(bigint,integer,boolean,text) TO authenticated;

-- The UI inserts and deletes meals. Settlement updates run with RPC owner privileges.
REVOKE ALL ON TABLE public.dining_records FROM PUBLIC, anon, authenticated;
DO $$
DECLARE v_column name;
BEGIN
  FOR v_column IN SELECT attname FROM pg_attribute
    WHERE attrelid='public.dining_records'::regclass AND attnum>0 AND NOT attisdropped
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES (%I) ON TABLE public.dining_records FROM PUBLIC, anon, authenticated',v_column);
  END LOOP;
END $$;
GRANT SELECT, INSERT ON TABLE public.dining_records TO anon, authenticated;
GRANT DELETE ON TABLE public.dining_records TO authenticated;

ALTER TABLE public.dining_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
-- Restrictive policies add conditions to every applicable permissive policy,
-- including older broad policies, without creating any new access.
DROP POLICY IF EXISTS dining_shared_member_required ON public.dining_records;
CREATE POLICY dining_shared_member_required ON public.dining_records AS RESTRICTIVE
  FOR ALL TO authenticated USING ((SELECT public.dining_is_shared_member()))
  WITH CHECK ((SELECT public.dining_is_shared_member()));
DROP POLICY IF EXISTS dining_anon_today_read_guard ON public.dining_records;
CREATE POLICY dining_anon_today_read_guard ON public.dining_records AS RESTRICTIVE
  FOR SELECT TO anon USING (record_date=(now() AT TIME ZONE 'Asia/Taipei')::date);
DROP POLICY IF EXISTS dining_anon_today_insert_guard ON public.dining_records;
CREATE POLICY dining_anon_today_insert_guard ON public.dining_records AS RESTRICTIVE
  FOR INSERT TO anon WITH CHECK (record_date=(now() AT TIME ZONE 'Asia/Taipei')::date);
DROP POLICY IF EXISTS dining_shared_member_required ON public.wallet_transactions;
CREATE POLICY dining_shared_member_required ON public.wallet_transactions AS RESTRICTIVE
  FOR SELECT TO authenticated USING ((SELECT public.dining_is_shared_member()));

DO $$
DECLARE
  v_role name;
  v_privilege text;
  v_table text;
  v_expected boolean;
BEGIN
  -- Reject unexpected grants inherited from existing roles before committing.
  FOREACH v_role IN ARRAY ARRAY['anon','authenticated']::name[] LOOP
    FOREACH v_table IN ARRAY ARRAY['public.dining_records','public.wallets',
      'public.wallet_transactions','public.dining_wallet_manual_compensations','public.dining_shared_login'] LOOP
      FOREACH v_privilege IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] LOOP
        v_expected := CASE v_table
          WHEN 'public.dining_records' THEN v_privilege IN ('SELECT','INSERT') OR (v_role='authenticated' AND v_privilege='DELETE')
          WHEN 'public.wallets' THEN v_privilege='SELECT'
          WHEN 'public.wallet_transactions' THEN v_role='authenticated' AND v_privilege='SELECT'
          ELSE false END;
        IF has_table_privilege(v_role,v_table,v_privilege) IS DISTINCT FROM v_expected
          OR has_table_privilege(v_role,v_table,v_privilege||' WITH GRANT OPTION') THEN
          RAISE EXCEPTION 'unexpected Dining effective privilege: % % %',v_role,v_table,v_privilege;
        END IF;
        IF v_privilege IN ('SELECT','INSERT','UPDATE','REFERENCES') THEN
          IF (NOT v_expected AND has_any_column_privilege(v_role,v_table,v_privilege))
            OR has_any_column_privilege(v_role,v_table,v_privilege||' WITH GRANT OPTION') THEN
            RAISE EXCEPTION 'unexpected Dining effective column privilege: % % %',v_role,v_table,v_privilege;
          END IF;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

COMMIT;
