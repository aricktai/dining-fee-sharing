# API Integration

## V4.6 共用地點排序（候選）

- `GET /rest/v1/rpc/dining_list_favorites` 公開回傳依位置排序的 `names` 及同一快照的字串版次 `revision`。舊首頁按名稱查詢的路由繼續支援。
- `dining_move_favorite(p_current,p_direction,p_expected_revision)` 只允許 Dining 成員，方向為 -1 或 1。舊版次一律拒絕並重載清單，使用者重新確認後才操作。新增、改名、刪除沿用原 RPC。
- 預覽若收到新版讀取 RPC 的 404，以舊版路由讀取及選取。新版共用寫入在沒有確認排序能力時停用。

## V4.2 共用地點

- 公開讀取 `GET /rest/v1/dining_shared_favorites?select=name&order=name.asc`。公開新增使用 `dining_add_favorite(p_name)`。這兩項使用公開 key，避免過期的歷史 session 阻擋公開操作。
- `dining_rename_favorite(p_current,p_name)` 與 `dining_delete_favorite(p_current)` 要求既有 Dining 登入，由資料庫核對成員。客戶端只送名稱。見 [公開新增與發布邊界](DOT_TASK_LOG.md#v42-共用常用地點)。

## Supabase

共用專案的維護範圍與正式 migration 授權見 [AGENTS.md](../AGENTS.md#141-shared-supabase-database)。

使用 REST API：
`/rest/v1/dining_records`

Auth 使用 Supabase password authentication。非今日紀錄的 INSERT 需要 authenticated token；若 token 過期，前端清除失效 token、重新顯示登入並在成功後續存，不變更既有 RLS。

V3.8 的新增紀錄 payload 包含 `side_dish_total`。目標環境需具備 [V3.8 additive migration](DATA_MODEL.md#v38-migration) 的欄位。查閱舊紀錄時，`null` 或缺少此欄位皆視為 0。

V3.9 的新增紀錄（V4.0.3 以前亦包含結清更新）的 payload 包含擴充後的 `transfers` 與由其推導的 `settlement_status`。目標環境缺少 `settlement_status` 時，依共用資料庫規則處理 [V3.9 additive migration](DATA_MODEL.md#v39-migration)。若 PostgREST 回報欄位不存在或 schema cache 錯誤，前端會 retry 只寫 `transfers` 並顯示警告；此降級模式可保留結清明細，但資料庫無法以欄位快速查詢狀態。V4.0.4 保留既有 RLS，結清更新由 RPC 處理。

## OpenStreetMap / Overpass
搜尋 restaurant / cafe，約 1200m 範圍。
查詢依序使用以下公開 endpoint，每個 request 最多等待 12 秒，每個 endpoint 每次搜尋只嘗試一次：
1. `https://overpass-api.de/api/interpreter`
2. `https://overpass.kumi.systems/api/interpreter`
3. `https://overpass.private.coffee/api/interpreter`

HTTP 5xx、network error、timeout 或 endpoint 回傳無法使用的資料時會自動嘗試下一個 endpoint；明確的 HTTP 4xx 不 fallback，避免對錯誤 query 重複送出。所有 endpoint 都失敗後才顯示一次使用者錯誤，完整原因只記錄於 console。搜尋期間鎖定搜尋按鈕，完成後一定恢復；搜尋失敗不清除已取得的定位。

Overpass QL 使用單一 `nwr["amenity"~"^(restaurant|cafe)$"]` selector、1200m 半徑與 server-side 10 秒 timeout，避免對相同 OSM object 類型建立重複查詢，同時維持原本範圍與餐廳／咖啡廳需求。

必須處理：
- HTTP error
- timeout
- invalid JSON
- missing name
- invalid/missing coordinates
- special characters

不得將 OSM 餐廳名稱不安全地直接插入 inline JavaScript。

## Google Maps
目前只是建立 Google Maps destination/search link，不是 Google Places API。

## Geolocation
使用 browser Geolocation API。
定位失敗不得阻止手動輸入餐廳。

## V4.0 Wallet RPC
首頁使用單次 `GET /rest/v1/wallets` 取得五人餘額；authenticated 使用者可讀取每人最近 50 筆 `wallet_transactions`。修改不直接 PATCH table，而呼叫：
- `wallet_apply_change`：topup / adjustment 與 ledger insert。
- `settle_transfer_with_wallet`：原子扣款、ledger insert、transfer method/time 與 record status。
- `reverse_wallet_settlement`：原子建立 reversal、加回餘額及重開 transfer。

所有 RPC 都要求 authenticated JWT 與唯一 reference key。錢包依賴 [V4.0 migration](DATA_MODEL.md#v40-wallet-tables-and-migration) 的資料表與 RPC。前端不執行 schema migration。

## V4.0.4 候選版本

V4.0.4 現金使用 set_transfer_cash，傳紀錄 ID、transfer index、目標狀態；取消時另傳先前 settled_at。成功重新讀取歷史。舊直接 PATCH 結清安全拒絕，僅新增餐費仍可使用歷史欄位相容 fallback。Wallet RPC 原簽名保留，timeout 或遺失回應使用原 reference。

### 正式預檢後的 V4.0.4 補修

V4.0.4 候選版取消直接用餐 UPDATE 權限。舊客戶端的 cash PATCH 會被拒，新增及安全刪除維持支援。

登入前仍可存取今日用餐及公開錢包摘要。受限資料與結清等帳務操作需沿用同一個共用登入，且其 JWT subject 已由管理員依 [發布計畫](V4.0.4_ROLLOUT.md#管理員綁定與撤銷) 綁定。
