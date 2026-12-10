# Changelog

## V4.6（候選）

- 歷史編輯與刪除圖示同尺寸。計算機成功帶入金額後關閉，焦點返回原按鈕。
- 常用地點快選增加間距，管理頁可公開新增。共用順序由 Dining 成員調整，之後的新增放在末尾。

## V4.5

- 統一手機三頁導覽，將定位、附近餐廳和今日同步狀態移至「今日用餐」標題區。Wi‑Fi 圖示區分服務連線狀態，歷史刪除與總餐費對齊。
- 常用地點使用雙欄快選、同列新增及獨立管理頁，返回保留用餐草稿。計算機移至用餐人員列的最右側。

## V4.4

- 首頁餐費區新增小計算機，可連續加減並把非負結果帶入總餐費或小菜。保留原始表單驗證與手動儲存。

## V4.3（2026-12-09）

- 歷史頁依台北月份保留近期與未結清紀錄，較早的已結清紀錄每次展開五筆。
- Dining 成員可編輯餐廳與備註。可證明從未結清的紀錄可在重算預覽後修改付款與分攤。

## V4.2

- 常用地點支援公開共用清單與新增。改名、刪除需既有 Dining 群組登入。個人地點保留在原裝置，逐筆明確加入才共享名稱。

## V4.1

- 平均分攤的基本份額向下取整元，精確尾差加到 A 的應付。保留原總餐費、實際代墊及舊紀錄。
- 今日待付款可安全結清，解鎖後需要再次確認。歷史頁提供錢包管理入口，首頁摘要只隱藏 P 卡片。

## V4.0.4 — Wallet Integrity & Settlement Hardening

- 現金結清與取消改為資料庫 RPC，拒絕舊版全量結清 PATCH。
- 驗證 wallet reference、錢包撤銷來源、有限金額、有效收付款成員與非匿名 claim。
- 方案 A 禁止刪除仍有錢包扣款的紀錄，全部撤銷後仍保留 ledger。
- 使用隔離 PostgreSQL 17.11 驗證全新安裝與 V4.0.3 升級。V4.0.4 由 PR #13 發布。


## V4.0.3
- 修正歷史成員搜尋誤匹配 JSON 欄位名稱的問題。成員比對涵蓋用餐、非零實付及轉帳雙方，其他文字比對餐廳、日期與時間。
- 修正今日與歷史紀錄的超長餐廳名稱溢出，以及手機錢包摘要的大額餘額越界。保留完整文字、金額格式與原有手機版面。
- Phase 2B 加入 Chromium／WebKit 離線瀏覽器回歸與網路隔離驗證。

## V4.0.2
- 修正平均及個別分攤可儲存高於總餐費的小菜金額的問題，保留小菜空白視為 0 的行為。
- 修正多人付款接受負數並改變 transfer 淨額的問題。儲存前也會拒絕非法的總餐費、小菜及個別主餐數值，並保留表單。
- 加入 Phase 2A 離線 Node.js 回歸測試，涵蓋金額邊界、原始缺陷與錢包負餘額。錢包規則及 Supabase schema 維持原樣。

## V4.0.1
- 將首頁 wallet summary 移到新增用餐表單之後、今日紀錄之前，縮小標題與 padding，五人餘額可在 iPhone 寬度自然換行。
- 首頁錢包區只保留餘額與「錢包管理」入口；負餘額維持合法狀態並以輕量警示色顯示。
- 移除歷史紀錄的「全部以現金結清」，保留每筆 transfer 的現金／付款者錢包選擇。
- 已結清 transfer compact 顯示狀態、方式與日期，並弱化「取消結清」；V4.0 wallet reversal 與 cash rollback 行為不變。
- 本版不變更 Supabase schema、migration、RPC 或 wallet business rules。

## V4.0
- 新增 A/S/E/J/P 獨立虛擬錢包、首頁 summary、儲值、人工調整與最近 50 筆交易明細。
- 歷史 transfer 可明確選擇現金或付款者自己的錢包；負餘額只提醒、不阻擋，receiver wallet 不增加。
- 新增 append-only wallet ledger、唯一 reference、reversal 關聯及三個 authenticated atomic RPC，避免重複扣款、重複加回與部分成功。
- 新增 additive/idempotent V4.0 migration、RLS 與最小 grants；production migration 由管理者手動執行。

## V3.9.3
- 附近餐廳搜尋加入三個公開 Overpass endpoints 的有限 fallback；HTTP 5xx、network error、timeout 與無效回應會自動切換 endpoint。
- 每個 request 加入 12 秒 browser-side timeout，並將 Overpass query 合併為單一 restaurant/cafe selector，維持原本 1200m 半徑。
- 搜尋期間顯示 loading 並鎖定按鈕，避免平行重複查詢；所有 endpoints 失敗時只顯示一次友善訊息，且保留既有定位。
- 維持 OpenStreetMap / Overpass、Google Maps link、常用地點與 Supabase schema 不變。

## V3.9.2
- 匿名使用者補登非今日紀錄時先要求登入，登入成功後自動繼續原本儲存。
- 登入失敗、取消及 token 過期重新登入時保留完整表單內容。
- 沿用既有 authenticated INSERT RLS，不新增或修改 Supabase schema migration。

## V3.9.1
- 將付款人與用餐 participants 分離，單一與多人付款皆可由固定 A/S/E/J/P 中未用餐的成員付款。
- 單一付款人預設改為 S，settlement 將非 participant 付款人的 owed 視為 0 並正確產生 transfers。
- 標題版本更新為較小的灰色 V3.9.1，並保留主標題既有樣式。
- 版本規則新增 patch version，供小功能調整、UI 微調、Bug fix 與行為修正使用。

## V3.9
- 新增 transfer 層級的 `settled` 與 `settled_at`，以及集中推導的五種整筆結清狀態。
- 歷史紀錄新增個別切換、全部結清、待付款摘要與結清狀態篩選。
- 舊 transfers 保持 `unknown`，首次操作時才向後相容升級全部 transfer。
- 新增 `settlement_status` additive migration 與 migration 尚未執行時的前端降級保存。

## V3.8
- 新增已包含於總餐費的小菜總額輸入與歷史紀錄顯示。
- 個別金額模式改為輸入個人主餐，自動顯示小菜分攤與應付金額。
- 以整數分分配除不盡的小菜餘額，並讓差額、付款與 settlement 使用新的應付結果。
- 新增向後相容的 `side_dish_total` 欄位 migration 說明。

## V3.7
- 強化 OSM / Overpass 搜尋錯誤處理。
- 避免特殊餐廳名稱造成 Safari string/URL 問題。
- 保留常用地點功能。

## V3.6
- 個別金額即時差額。
- 多人付款即時差額。
- 個別金額不預填平均值。
- 歷史單筆刪除。

## V3.5
- 建立此階段 baseline。
- 修正 iPhone date/time 視覺尺寸。
- 加入常用地點。

## Version Rule
Feature versions may use V3.9 → V4.0; patch fixes may use V4.0 → V4.0.1.
