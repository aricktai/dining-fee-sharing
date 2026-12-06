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

PR #13 的[首次 CI](https://github.com/aricktai/dining-fee-sharing/actions/runs/47546868625) 在 PostgreSQL 17.11 跑完 92 項，78 PASS（含 5 項行為觀察）、14 FAIL、0 SKIP、0 BLOCKED。以下是使用合成資料重現的失敗，仍會阻擋 `regression`。

| 優先級 | 重現方式與實際結果 | 建議修正 |
| --- | --- | --- |
| 高 | `persistSettlement` 全量 PATCH 使用錢包結清前的快照。同一筆或另一筆現金結清，以及現金取消，都曾覆蓋 wallet metadata。扣款與 −200 餘額保留，正常撤銷失敗（3 項）。 | 讓現金結清與取消透過同一個鎖定流程更新目標 transfer，或以版本檢查拒絕過期寫入。 |
| 高 | `reverse_wallet_settlement` 用 transfer 內的交易 ID 指向另一筆餐費的帳本時，接受撤銷（1 項）。 | 比對原交易的餐費、transfer index、成員與類型，再撤銷。 |
| 高 | `wallet_apply_change` 接受 `numeric 'NaN'` 儲值。`settle_transfer_with_wallet` 接受不存在的收款成員 `Z`（各 1 項）。 | RPC 明確拒絕非有限金額，結清前核對收付款成員。 |
| 高 | 結清或撤銷重用另一筆餐費、transfer index 或交易類型的 reference，會回報 `already_processed`（7 項）。 | 在回報冪等成功前比對操作類型與完整目標，遇到不符的 reference 明確拒絕。 |
| 高 | 有 EXECUTE 權限的 `authenticated` SQL 角色缺少 claim 時，三個 RPC 都因 NULL 比較接受呼叫（1 項）。空值、其他角色與缺少 EXECUTE 權限的角色維持拒絕。 | 在函式內用 NULL-safe 條件拒絕缺失 claim。正式 Auth／JWT 是否能到達此路徑仍需另案確認。 |

重建環境中的刪除行為需要產品決策。刪除錢包已結清的餐費後，原帳本保留、`dining_record_id` 因 `ON DELETE SET NULL` 變成 NULL、錢包餘額維持扣款後金額，正常撤銷已無可查詢的餐費。需決定是否限制刪除、要求先撤銷，或保留可撤銷的來源。現金結清、已撤銷錢包結清及未結清紀錄的刪除也保留為行為觀察。

重建的 dining baseline 可接受 V4.0.2 前端阻擋的部分金額。正式資料庫是否另有約束、dining RLS、Data API 或 Auth 防護仍待獨立驗證。

## V4.0.4 候選驗證

V4.0.4 加入第四份 candidate migration。在同一隔離 instance 分別測試 fresh 安裝及合成 V4.0.3 資料 upgrade，驗證資料未改寫、合法操作續用及異常資料的安全拒絕。上節 14 項原始重現與 GitHub Actions 記錄保留供比對。

### 正式預檢後的 V4.0.4 補修

本機補修新增 14 個案例，驗證人工補償、禁止重複退款和有效 grants。Bootstrap 模擬過寬 ACL 與 PUBLIC 欄位授權。過期 PATCH 驗證目前 ACL 拒絕，另在隔離庫暫用舊 ACL 驗證 trigger 的第二層防護。前一輪 CI 不代表本次變更已通過。

共用登入案例使用由隔離 runner 寫入的單一合成 UUID。涵蓋會員的歷史／補登／刪除與四個寫入 RPC、非會員與缺失或無效身分、匿名登入、空設定、無 JWT 的公開操作，以及 client 無法直接存取設定表、補償表和內部 helpers。測試保留寬鬆 permissive policies，以證明 restrictive policies 能限制權限組合。合成 claims 僅驗證 PostgreSQL 邏輯。
