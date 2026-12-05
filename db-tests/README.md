# Phase 2D 隔離 PostgreSQL 整合測試

```sh
npm run test:db
```

使用 PostgreSQL **17.11** 官方 image。Docker 可用時，指令會啟動自己的無網路容器，以 tmpfs 存資料並在結束後移除。GitHub Actions 的 `regression` job 使用專用 PostgreSQL service container 與 health check。兩種模式都沒有公開 DB port，透過容器內的 Unix socket 執行 psql。Windows 若未安裝 Docker，真實 DB 驗證由 Actions 執行，前端 `npm run test:all` 可獨立使用。

Runner 在寫入前先核對 Docker 容器 ID、固定 image digest、每次執行的 marker、專用 DB 與角色、tmpfs 及 port 隔離，再驗證 DB 是全新的 17.11 instance。它會寫入並重新核對 DB marker，才套用 SQL。Docker 與 psql 各使用明確環境，runner 不讀取 `DATABASE_URL`、Supabase 設定或 `.env`。依 [AGENTS.md §14.1／§14.2](../AGENTS.md#141-shared-supabase-database)，禁止使用正式 Supabase、Research、憑證、備份或雲端測試專案。

## 測試界線

- `bootstrap/baseline.sql` 根據 DATA_MODEL.md 建立原有的 `dining_records` 與文件所述 RLS 意圖，含遷移前的合成資料。正式 Supabase 的實際 baseline、額外約束與 RLS 尚未核對。
- `bootstrap/auth-shim.sql` 建立三個真正的 PostgreSQL 測試角色，並以 session setting 模擬 `auth.role()`。這裡沒有 JWT、Supabase Auth 驗證、PostgREST 或 Data API。
- Runner 依序直接讀取 repo 三份歷史 migration，並驗證 V4.0 wallet migration 重跑後餘額與帳本仍保留。正式 wallet RPC、indexes、grants 和 constraints 皆由原 SQL 建立。
- `fixtures/assertions.sql` 的 trigger 只存在於棄用 DB。測試會在真正觸發帳本寫入、紀錄更新、唯一鍵或 overflow 錯誤後對照餘額、ledger、transfers 和狀態。比較發生在外層案例回滾前。
- `cases/` 包含獨立命名的 SQL 與並行案例。並行測試用獨立 psql sessions，從 `pg_stat_activity` 和 `pg_blocking_pids` 確認兩個操作確實重疊。stale PATCH 案例由另一個 session 先讀取快照，再送全欄位 JSONB 更新。
- 結果列出 PASS、FAIL、SKIP、BLOCKED 和 characterization。真正的帳務驗證失敗會讓既有 `regression` check 失敗。刪除已結清紀錄屬於待定產品規則，測試只記錄本次重建的實際行為。

## V4.0.3 重現重點

以下測試保留應有的拒絕或一致性要求。詳細結果按案例名顯示於 GitHub Actions 的 PostgreSQL Integration Testing 步驟。

| 範圍 | 原 SQL 或前端路徑 | 待核對影響 |
| --- | --- | --- |
| 非有限值、收款成員 | `wallet_apply_change` 金額驗證、`settle_transfer_with_wallet` 的 `v_to` 驗證 | 拒絕 NaN 和不合法收款成員，避免污染餘額或帳本 |
| Reference 碰撞 | 結清及撤銷的 `already_processed` 路徑 | 不同操作不能借用既有交易參考碼而回報成功 |
| 撤銷來源 | `reverse_wallet_settlement` 依交易 ID 取出原 settlement | 只能撤銷同一餐費與 transfer 的帳本交易 |
| 空白或缺失 claim | 三個 RPC 的 `auth.role() <> 'authenticated'` | 需區分資料庫角色的 EXECUTE grant 與函式內的 claim 檢查 |
| Cash／wallet 交錯 | `persistSettlement` 的 transfers PATCH | 先前的快照可能覆蓋 wallet metadata，造成扣款仍在卻無法正常撤銷 |
| 刪除用餐 | ledger 的 `ON DELETE SET NULL` | 需由產品決定是限制刪除、要求先撤銷，或有其他處理規則 |

重建的 dining baseline 不代表正式資料庫現況。比對 V4.0.2 已有的前端金額檢查時，額外的伺服器端保護仍需另案確認。
