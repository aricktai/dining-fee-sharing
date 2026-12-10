# Current State

## Version
**V4.6**（候選，正式版本 V4.5）

V4.6 增加共用常用地點排序及管理頁公開新增，並調整歷史圖示、快選間距及計算機帶入後的關閉行為。發版順序與唯讀降級見 [V4.6 發布檢查](RELEASE_CHECKLIST.md#v46-常用地點排序候選)。

V4.5 統一主導覽，將今日同步狀態、定位與附近餐廳整合進「今日用餐」標題區，調整歷史編輯及刪除位置，並將常用地點改為雙欄快選及獨立管理頁。主線與兩站的實際部署核對記錄於 [PR #22](https://github.com/aricktai/dining-fee-sharing/pull/22)。介面詳見 [手機導覽規格](UI_SPEC.md#v45-手機導覽與紀錄版面)。

V4.4 的 [PR #21](https://github.com/aricktai/dining-fee-sharing/pull/21) 發布了首頁餐費小計算機，可連續加減並帶入指定欄位。見 [餐費小計算機規格](PRODUCT_SPEC.md#v44-餐費小計算機)。

V4.3 已於 2026-12-09（台灣時間）發布，發布提交為 `439a9febff24fa6ef0e44d53e5a45fc9fd63c4d3`。歷史以台北月份分組，較早已結清的紀錄每次展開五筆，未結清、部分結清或狀態不明的紀錄保持可見。Dining 成員可編輯餐廳名稱與私有備註，財務編輯僅適用於可證明從未結清的紀錄。見 [V4.3 發布證據](DOT_TASK_LOG.md#v43-正式發布與文件交接)。

V4.2 與 V4.3 的 Dining migrations 均已正式套用。共用常用地點失效時仍可手動記餐，本機個人地點須逐筆點選才共享名稱。見 [發布與回退](V4.3_ROLLOUT.md) 及 [iPhone Safari 整合驗收](V4.3_IPHONE_SAFARI_ACCEPTANCE.md)。

## Implemented Baseline
- [x] A/S/E/J/P
- [x] date/time
- [x] restaurant / total
- [x] average split
- [x] individual split
- [x] individual starts blank
- [x] individual real-time discrepancy
- [x] single payer
- [x] multi payer
- [x] multi-payment real-time discrepancy
- [x] settlement transfers
- [x] geolocation
- [x] OSM nearby search
- [x] OSM nearby search 的三個 endpoint fallback、12 秒 request timeout 與重複送出防護
- [x] Google Maps link
- [x] favorites add/list/select/delete
- [x] favorites localStorage
- [x] today's records
- [x] Supabase history authentication
- [x] history search
- [x] history single-record deletion
- [x] iPhone Safari input handling
- [x] 小菜總額輸入與歷史顯示
- [x] 個別模式的小菜逐分精確分攤與自動應付金額
- [x] 每筆 transfer 的結清狀態與結清時間追蹤
- [x] 整筆紀錄的結清狀態與歷史篩選
- [x] V3.8 舊 transfers 的 unknown 相容及首次操作升級
- [x] 付款人與用餐 participants 分離，固定 A/S/E/J/P 均可付款
- [x] 單一付款人預設為 S，且多人付款支援非 participant
- [x] 匿名補登非今日紀錄時要求登入，成功後自動續存並保留表單
- [x] V4.0.2 在用餐紀錄儲存前檢查金額是否為有限且非負，並限制小菜不得超過總餐費。錯誤時保留表單。見 [V4.0.1 原始重現案例](../tests/README.md#v401-問題重現已於-v402-修正)。

## Known Risks
- OSM/Overpass 的三個公開 endpoints 仍都是外部服務；fallback 可降低單點暫時失敗，但全部 instances 同時忙碌時仍可能失敗。
- iOS native date/time controls require visual regression testing.
- `settlement_status` 查詢欄位由 [V3.9 migration](DATA_MODEL.md#v39-migration) 建立。若目標環境缺少欄位，前端會退回只保存 `transfers` 並顯示警告。

## Regression testing

Phase 2A 的 [離線 Node.js 回歸套件](../tests/README.md) 可用 `node --test` 執行。Phase 2B 的 [Playwright 瀏覽器套件](../e2e/README.md) 以合成資料操作 Chromium 和 WebKit，涵蓋主要功能及 375、390、430px 介面。iPhone Safari 實機與 PostgreSQL 整合分別需要人工驗收與隔離環境。

V4.0.3 修正歷史成員搜尋誤匹配，以及窄螢幕上的長餐廳名稱和大額餘額溢出。原始重現案例仍由兩個瀏覽器引擎驗證。見 [V4.0.2 問題重現與修正](../e2e/README.md#v402-問題重現與-v403-修正)。

Phase 2C 的 [Dining Regression CI](CI.md) 使用標準 GitHub-hosted Linux runner 執行三套既有回歸測試。`regression` check 供 PR 驗證與後續設定 Required Status Checks。

Phase 2D 以[隔離 PostgreSQL 17.11](../db-tests/README.md) 驗證三份原始 migrations、錢包 RPC、並行與 rollback。首次 CI 共 92 項，78 PASS、14 FAIL，確認現金快照覆寫、撤銷來源、reference 碰撞、RPC 輸入與 NULL claim 問題。草稿 PR 保留阻擋合併的測試；刪除已結清紀錄需確認產品規則。Dining RLS baseline 依文件建立，正式 Supabase 與 Research 環境未納入。

## Version Sequence
版本分類及純文件維護規則見 [AGENTS.md](../AGENTS.md#5-versioning-rule)。

## V4.0.1 UI Simplification
- [x] 首頁 wallet summary 位於主要輸入流程之後、今日紀錄之前，並採 compact 可換行版面
- [x] 歷史紀錄只保留每筆 transfer 的現金／付款者錢包結清，移除批次全部現金結清
- [x] 已結清 transfer 以 compact 狀態／方式／日期顯示，取消結清降為 secondary action
- [x] Wallet settlement、cash settlement、reversal、負餘額與資料模型維持 V4.0 行為

## V4.0 Wallet Implementation
- [x] 首頁一次讀取五人 wallet summary
- [x] 獨立錢包儲值、人工調整與最近 50 筆明細
- [x] 現金／付款者本人錢包結清及 method 顯示
- [x] 負餘額提醒但不阻擋
- [x] wallet settlement/reversal 原子 RPC、reference idempotency 與 audit trail

## Deployment Requirement
錢包功能依賴 `supabase/migrations/20260922000000_v4_wallets.sql` 所定義的 tables 和 RPC。正式環境的套用狀態需另行核對。若目標環境缺少 migration，依 [共用資料庫與授權規則](../AGENTS.md#141-shared-supabase-database) 處理。

## V4.0.4 正式基準

V4.0.4 將現金、錢包結清及取消交由 database RPC。舊版直接改寫 transfers 會被拒。刪除有未撤銷錢包扣款的紀錄前須完成撤銷。V4.1 沿用這個已發布的基準。見 [PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13)。

### 正式預檢後的 V4.0.4 補修

V4.0.4 收斂 Dining 表權限，並新增管理者限定的歷史人工補償關聯。V4.1 不含 SQL 變更。見 [V4.0.4 發布計畫](V4.0.4_ROLLOUT.md)。

## V4.1 已發布功能

- 歷史以「錢包管理」取代內頁的「今日」，沿用登入；頁首「今日用餐」仍可返回。
- 首頁錢包摘要隱藏 P 的卡片，P 仍可在錢包管理中操作。
- 今日待付款可用受保護的 RPC 結清。解鎖後刷新並定位，須再操作一次。
- 新建平均分攤的基本份額向下取整，尾差由 A 承擔，原始總餐費及實付照原值儲存。
