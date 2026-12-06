BEGIN;
INSERT INTO public.dining_records(id,restaurant,transfers,settlement_status) VALUES
  (20,'Synthetic cash','[{"from":"A","to":"E","amount":20,"settled":true,"settled_at":"2026-01-02T00:00:00Z","settlement_method":"cash"}]','settled'),
  (21,'Synthetic prior wallet','[{"from":"A","to":"S","amount":200,"settled":false}]','unsettled'),
  (22,'Synthetic legacy method','[{"from":"J","to":"S","amount":10,"settled":true,"settled_at":"2026-01-02T00:00:00Z"}]','settled'),
  (23,'Synthetic unlinked debit','[]','not_required'),
  (24,'Synthetic missing source','[{"from":"A","to":"S","amount":10,"settled":true,"settlement_method":"wallet","wallet_transaction_id":99999}]','settled'),
  (25,'Synthetic open','[{"from":"S","to":"A","amount":12,"settled":false}]','unsettled');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.role='authenticated';
SELECT public.wallet_apply_change('A','topup',150,NULL,'upgrade-topup');
SELECT public.wallet_apply_change('S','topup',50,NULL,'upgrade-positive');
SELECT public.settle_transfer_with_wallet(21,0,'wallet-settlement:21:0:A:S:20000:0');
SELECT public.reverse_wallet_settlement(21,0,'wallet-reversal:'||
  (SELECT id FROM public.wallet_transactions WHERE reference_key='wallet-settlement:21:0:A:S:20000:0'));
SELECT public.settle_transfer_with_wallet(21,0,'wallet-settlement:21:0:A:S:20000:1');
RESET ROLE;
UPDATE public.wallets SET balance='NaN' WHERE person='P';
INSERT INTO public.wallet_transactions(person,type,amount,balance_after,dining_record_id,transfer_index,transfer_from,transfer_to,reference_key)
VALUES ('E','settlement',-17,-17,23,0,'E','S','upgrade-orphan');
UPDATE public.wallets SET balance=-17 WHERE person='E';
DELETE FROM public.dining_records WHERE id=23;
COMMIT;
