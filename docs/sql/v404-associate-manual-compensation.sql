-- Parameterized psql template. Authorized Dining administrator only.
-- Bind settlement_id, adjustment_id, original_record_id, confirmation_reason
-- and confirmed_at privately. confirmed_at must include a time zone.
-- Default is a rehearsal. Use COMMIT in the private execution copy only after
-- separate user approval of these two existing transactions and the reason.
BEGIN;
INSERT INTO public.dining_wallet_manual_compensations
  (settlement_id,adjustment_id,original_record_id,confirmation_reason,confirmed_at)
VALUES (:'settlement_id'::bigint,:'adjustment_id'::bigint,:'original_record_id'::bigint,
  :'confirmation_reason',:'confirmed_at'::timestamptz);
ROLLBACK;
