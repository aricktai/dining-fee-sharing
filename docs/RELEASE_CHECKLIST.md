# Release Checklist

## V4.6 常用地點排序（候選）

1. 正式 V4.5 維持原服務。候選版本在缺少新版讀取 RPC 的環境以舊 API 顯示唯讀快選。
2. 正式 migration 須另行核准。核對候選 SHA 及 `supabase/migrations/20261210000000_v46_favorite_order.sql`，確認既有 Dining 共用地點物件、限流 singleton、成員函式及相關 ACL。只使用核准的 Dining 範圍。
3. 核准遷移後，核對舊版名稱查詢、新版公開排序查詢、有效的函式權限，以及 API schema cache。合併與發布另須核准。保留唯讀降級，直到新版 API 可用。
4. 若前端需回退至 V4.5，保留新欄位與原 RPC 簽名。V4.5 仍依名稱顯示並可使用既有操作；共用順序保存在資料庫，V4.6 恢復後可繼續使用。避免以舊快照覆寫新變更。

V4.3 歷史編輯與結清修訂號的分階段切換，見 [V4.3 發布順序與回退](V4.3_ROLLOUT.md)。

## Version
- [ ] 確認目前版本及變更規模。
- [ ] 依 [版本規則](../AGENTS.md#5-versioning-rule) 核對目標版本。純文件維護沿用目前網站版本。

## Core
- [ ] A/S/E/J/P
- [ ] date/time
- [ ] restaurant
- [ ] total
- [ ] split
- [ ] payment
- [ ] settlement

## Real-time
- [ ] individual discrepancy
- [ ] multi-payment discrepancy
- [ ] individual starts blank

## Location
- [ ] geolocation
- [ ] OSM
- [ ] Google Maps
- [ ] favorites add/list/select/delete
- [ ] localStorage

## Supabase
- [ ] today
- [ ] auth history
- [ ] search
- [ ] delete
- [ ] RLS
- [ ] 確認目標環境具備本次所需 schema。若缺少 migration，依 [共用資料庫規則](../AGENTS.md#141-shared-supabase-database) 處理，正式環境需使用者明確授權。
- [ ] wallet RPC grants and RLS verified

## Wallet V4.0
- [ ] A/S/E/J/P initial balances
- [ ] topup and signed adjustment ledger
- [ ] negative balance settlement remains enabled
- [ ] cash/wallet settlement methods
- [ ] duplicate settlement and reversal idempotency
- [ ] atomic rollback on forced dining update failure
- [ ] latest-50 transaction history

## Mobile
- [ ] iPhone 16 Pro
- [ ] date/time size
- [ ] keyboard
- [ ] scrolling

## Regression
- [ ] 從 repo 根目錄執行 `node --test`，區分通過與已知失敗。回歸套件有新增或修改時一併執行 `node tests/verify-mutations.cjs`。見 [suite 說明](../tests/README.md)。
- [ ] 執行 [Playwright 套件](../e2e/README.md)，確認 Chromium 與 WebKit 的功能與手機版面，記錄失敗或環境阻擋。可用 `npm run test:all` 一次執行三套檢查。
- [ ] 依變更範圍補做瀏覽器人工驗收。錢包交易原子性、rollback、RLS、concurrency 與 idempotency 應在隔離資料庫驗證。
- [ ] OSM change did not break favorites
- [ ] UI change did not break input
- [ ] history change did not break today
- [ ] calculation change did not break settlement

- [ ] 涉及資料庫時核對隔離 PostgreSQL 整合結果，包含並行與故障注入。見 [DB Test 說明](../db-tests/README.md)。

## GitHub 與 Vercel

- [ ] 確認最新 PR commit 的 [Dining Regression CI](CI.md) `regression` check 通過。

- [ ] 從最新 `main` 建立開發分支並開 PR，依 [測試計畫](TEST_PLAN.md) 執行本機及相關回歸檢查。
- [ ] Vercel Preview 為 READY，commit 與 PR head 一致。
- [ ] 使用者完成人工驗收並決定是否合併。涉及寫入時依 [Preview 與測試資料規則](../AGENTS.md#142-preview-and-test-data)。
- [ ] 使用者合併後，確認 GitHub Pages 從 `main` 根目錄發布，以及 Vercel Production 從同一合併 commit 自動部署。
- [ ] 對兩個正式入口執行唯讀 smoke test。

## V4.0.4 候選版本

V4.0.4 必須先完成 [migration review 和發布計畫](V4.0.4_ROLLOUT.md) 的唯讀預檢、群組 JWT 確認及正式授權，再由使用者決定合併。候選 PR 維持 Draft。

### 正式預檢後的 V4.0.4 補修

- [ ] 取得通用 migration 與單筆補償關聯的各自授權。再次唯讀查核所有未釐清孤立扣款、無效或重複關聯與帳務差異均為零。
- [ ] 核對正式 JWT、非 Dining 帳號存取範圍及有效表與欄位 grants。
