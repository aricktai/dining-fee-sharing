# Data Model

## V4.6 共用地點順序（候選）

Dining 專用 `public.dining_shared_favorites.sort_position` 儲存唯一正整數位置。`public.dining_favorite_add_budget.list_revision` 記錄共用清單版本。所有共用異動鎖定同一筆私有預算列，清單實際變更才增加版本，排序於同一交易交換相鄰位置。舊 API 的名稱欄位權限維持原樣，位置與預算不開放直接讀寫。

## V4.2 共用常用地點

`public.dining_shared_favorites` 只保存 `name`，由 RLS 與欄位 grants 提供公開讀取。大小寫不敏感的索引確保同名不可重複。`public.dining_favorite_add_budget` 保留一筆全站計數及時間起點，只供新增 RPC 使用。沒有來源個資、位置或用餐／帳務關聯。見 [公開新增邊界](DOT_TASK_LOG.md#v42-共用常用地點)。

本文件描述 Dining 的資料模型。共用 Supabase 專案的物件歸屬、Research 保護範圍與 migration 授權見 [AGENTS.md](../AGENTS.md#141-shared-supabase-database)。

Table: `public.dining_records`

| Column | Type |
|---|---|
| id | bigint |
| created_at | timestamptz |
| record_date | date |
| meal_time | time |
| restaurant | text |
| participants | jsonb |
| total | numeric |
| side_dish_total | numeric, not null, default 0 |
| split_mode | text |
| pay_mode | text |
| owed | jsonb |
| paid | jsonb |
| transfers | jsonb |
| settlement_status | text, not null, default `unknown` |
| latitude | double precision |
| longitude | double precision |

## JSON
participants:
`["A","S","E"]`

owed:
`{"A":200,"S":150,"E":150}`

paid:
`{"A":500}` 或 `{"A":100,"S":200,"E":200}`

`paid` 的 key 不受 `participants` 限制；例如 `participants = ["A","E","J"]` 時，`paid = {"S":900}` 是合法資料。非 participant 付款人的 owed 視為 0。此規則沿用既有 JSONB 欄位，不需要 migration。

V3.9 transfers：
`[{"from":"S","to":"A","amount":150,"settled":false,"settled_at":null}]`

`settled_at` 在結清時保存完整 ISO datetime，取消結清時為 `null`。V3.8 以前的 transfer 若缺少 `settled`，前端推導為 `unknown`，不會當作尚未結清；第一次操作任一 transfer 時才將同一紀錄的全部 transfers 升級。

`settlement_status` 只保存由 transfers 推導的查詢值：`unknown`、`unsettled`、`partial`、`settled`、`not_required`。JSON transfers 是結清事實的主要來源。

`side_dish_total` 保存已包含在 `total` 內的小菜總額。舊資料與缺少該值的資料在前端一律視為 0。

## V3.8 Migration

```sql
alter table public.dining_records
  add column if not exists side_dish_total numeric not null default 0;

alter table public.dining_records
  drop constraint if exists dining_records_side_dish_total_nonnegative;

alter table public.dining_records
  add constraint dining_records_side_dish_total_nonnegative
  check (side_dish_total >= 0);
```

## RLS Intent
anon：
- SELECT today
- INSERT today

authenticated：
- SELECT all
- INSERT / UPDATE / DELETE

前端禁止 service_role key。

## V3.9 Migration

目標環境缺少此欄位時才需套用。套用至正式環境須依 [migration 授權規則](../AGENTS.md#migration-rules)，由管理者在 Supabase SQL Editor 執行。新增欄位時既有列保留預設 `unknown`，無需另外回填。

```sql
alter table public.dining_records
  add column if not exists settlement_status text not null default 'unknown';

alter table public.dining_records
  drop constraint if exists dining_records_settlement_status_check;

alter table public.dining_records
  add constraint dining_records_settlement_status_check
  check (
    settlement_status in (
      'unknown',
      'unsettled',
      'partial',
      'settled',
      'not_required'
    )
  );
```

## V4.0 Wallet Tables and Migration
完整可執行 SQL 位於 `supabase/migrations/20260922000000_v4_wallets.sql`。

`wallets`：`person text PK`、`balance numeric(14,2)`（**允許負數，沒有 nonnegative constraint**）、`updated_at timestamptz`。

`wallet_transactions`：identity `id`、時間、person、`type`、signed `amount`、`balance_after`、可選 dining record/transfer metadata、note、唯一 `reference_key`、可選 `reverses_transaction_id`。`dining_record_id` 使用現有 bigint PK；`transfer_index` 穩定識別當下 JSON array 項目。

V4.0 transfer：
`{"from":"A","to":"S","amount":200,"settled":true,"settled_at":"...","settlement_method":"wallet","wallet_transaction_id":123,"wallet_reference_key":"..."}`。未結清 method 為 null；cash 不含 wallet metadata；舊資料缺 method 保持不變。reversal 後增加 internal `wallet_cycle`，允許未來重新結清而不重用已消耗 reference。

### RLS / Grants
`wallets` 允許 anon/authenticated SELECT；`wallet_transactions` 僅 authenticated SELECT。無 client direct write grant；authenticated 只執行 `wallet_apply_change`、`settle_transfer_with_wallet`、`reverse_wallet_settlement`。

## V4.0.4 候選版本

V4.0.4 候選 migration 新增 wallet_transactions.operation_record_id 及 wallet_generation，保存新交易的不可變 scope。既有 FK 仍在安全刪除時 SET NULL。原帳本與欄位內容保留。用餐表的直接結清寫入和未撤銷扣款刪除由 Dining-specific triggers 防護。

### 正式預檢後的 V4.0.4 補修

歷史人工補償另存於 `public.dining_wallet_manual_compensations`。原扣款與調整各有唯一 FK，並保存原用餐 ID、分類、確認理由、時間與寫入者。RLS 無 client policy，anon 與 authenticated 無有效權限。用餐表 anon 僅 SELECT/INSERT，authenticated 另有 DELETE，結清走 RPC。

`public.dining_shared_login` 只有一個可選的 singleton 列，保存由管理員核可的共用帳號 UUID。無 client 表權限或 policy。用餐與帳本的成員限定 RLS 以及四個公開寫入 RPC 共用同一伺服器端判定；未綁定時受限操作停止。
