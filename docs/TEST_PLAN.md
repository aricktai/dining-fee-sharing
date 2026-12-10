# Test Plan

## V4.6 手機與共用順序（候選）

- 在 375、390、430 px 驗證同尺寸歷史圖示、計算機成功帶入及焦點回復、無效算式、兩處新增欄、長名稱與快選間距。
- 驗證公開新增、首末界線、解鎖後重新操作、排序與快選一致、草稿保留、過期版次重載及遷移前唯讀降級。
- 驗證管理列預設收合、單一展開、鍵盤切換、兩組按鈕分隔及 44 px 觸控區。連續移動與改名後跟隨同一筆，刪除清除選取，操作等待期間切換其他列時保留新選取。
- 隔離 PostgreSQL 核對舊版查詢、原始名稱順序、限流、權限、不影響其他 Dining 資料，以及並行搬移只接受一次。

## V4.5 手機導覽及同步

- 375、390、430px 核對主列、次列、頁面選中態、登入及鎖定、定位搜尋、長名稱與 44px 觸點。歷史卡片操作維持既有確認、刪除與結清保護。
- 比對今日標題與主導覽的寬高及內距，確認藍色選取提示留在主導覽。核對歷史編輯在右上，刪除與總餐費同列置中；常用地點在輸入框右側置中，計算機與所有用餐人員同列。
- 延遲或失敗的今日請求顯示同步中及錯誤。回到今日後沿既有方式重試，成功回應才轉綠。確認儲存失敗及相容性警告仍可見。
- 用合成請求區分等待、成功、HTTP 錯誤與連線中斷。確認 Wi‑Fi 在標題文字左側，只有連線中斷顯示斜線；HTTP 錯誤仍顯示驚嘆號及既有錯誤資訊。
- 在三種手機寬度檢查雙欄清單、長名換行及末列靠左。驗證同列公開新增、無效名稱提示、點選後等待手動儲存、管理頁返回保留草稿，以及解鎖、取消與改刪後更新。
- 回歸 V4.4 計算機的 580 − 460 帶入小菜 120 與無自動送出。見 [iPhone Safari 整合清單](V4.3_IPHONE_SAFARI_ACCEPTANCE.md)。

## V4.4 餐費小計算機

- 從首頁載入 580，連按減、460，帶入小菜 120。再清除並獨立累計總餐費。確認只有目標欄位變更、個別小菜分攤與差額更新，而且操作未送出紀錄。
- 確認兩位小數的連算、精確零、負值、未完成算式、超過精度及無法精確帶入的結果。從面板直接關閉後，原欄位仍可手輸。
- 於 375、390、430px 的 Chromium／WebKit 手機配置測試按鍵、焦點、鍵盤修正與關閉。實機 iPhone Safari 另行驗收。

## 測試現況

- 從 repo 根目錄執行 `node --test`。離線套件直接執行 `index.html` 的 JavaScript，涵蓋語法、主要 UI 入口、版本、分攤、付款、transfer、結清及前端 wallet RPC。見 [執行方式、負向驗證與歷史重現](../tests/README.md)。
- [Dining Regression CI](CI.md) 在 Linux runner 依序執行三套測試。PR 的 `regression` check 可查看各階段是否通過，以及 Playwright 的失敗診斷。
- Phase 2B 以 `npm run test:e2e` 執行 [Playwright](../e2e/README.md)，涵蓋真實瀏覽器輸入、主要功能、合成 API、手機版面與網路隔離。兩套測試及 mutation 可用 `npm run test:all` 依序執行。
- 本機可用靜態 HTTP server 預覽根目錄，並以 Node.js 檢查內嵌 JavaScript 語法。iPhone Safari 操作需另外驗收。
- 以下清單亦包含人工驗收。iPhone Safari 的原生輸入與實際權限仍需在實機驗證。真正的 RLS、錢包交易、rollback、concurrency 與 idempotency 需在隔離的 PostgreSQL 環境測試。執行 Preview 或資料寫入案例時依 [測試資料規則](../AGENTS.md#142-preview-and-test-data)。

## 隔離資料庫整合

`npm run test:db` 驗證原始 wallet SQL、權限、故障回滾與多 session 一致性。用餐表的 RLS 測試依文件的 baseline。重現、限制與執行方式見 [DB Test 說明](../db-tests/README.md)。

## Record
- 1～5 人
- average
- individual blank
- individual 100+200+blank / total 500 → 尚差 200
- exact → 已相符
- over → 超出
- average: total 1000 / side dish 200 / 4 people → each owed 250
- individual: total 1000 / side dish 200 / meals 180+220+150+250 → owed 230+270+200+300 and exact
- individual shortage: total 1000 / side dish 200 / meals total 750 → owed total 950 and 尚差 50
- no side dish: side dish blank or 0 → owed equals meals, no NaN/Infinity
- indivisible side dish: 100 / 3 people → cent allocation totals exactly 100
- participant change: side dish 200, 4 → 5 people changes share from 50 to 40 immediately

## Payment
- single payer defaults to S and can change to A/E/J/P
- single payer can be any A/S/E/J/P member not selected as a participant
- multi payer 100+200+blank / total 500 → 尚差 200
- multi payer includes all A/S/E/J/P regardless of participants
- exact
- over

## Settlement
- single payer
- multi payer
- unequal owed
- individual meals + side dish + multi payer uses calculated owed in transfers
- new transfer defaults to `settled=false`, `settled_at=null`, record `unsettled`
- toggle one transfer settled/unsettled and verify ISO time is created/cleared
- mixed transfer states derive `partial`; all true derives `settled`
- history does not render a batch 「全部以現金結清」 action
- no transfers derives `not_required`
- legacy transfers without `settled` derive `unknown`, not `unsettled`
- first legacy toggle upgrades all transfers; selected is true and the rest false
- pending filter includes only unsettled/partial; completed includes only settled/not_required
- reload after update retains transfers, timestamps, and derived status
- participants A/E/J, total 900, S paid 900 → A/E/J each owe 300 and transfer to S
- participants A/E/J, total 900, S paid 600 + A paid 300 → only E/J transfer 300 each to S
- non-participant payer transfers can progress unsettled → partial → settled through individual toggles

## Favorites
- add from OSM
- open favorites
- select favorite
- delete favorite
- reload and verify persistence
- duplicate add behavior

## OSM
- primary success does not call a fallback
- primary HTTP 504 falls back and renders successful fallback results without an intermediate error
- primary request timeout is aborted after 12 seconds and falls back without locking the UI
- primary network error falls back
- all endpoints failing displays `附近餐廳服務目前較忙碌，請稍後再試。` once
- explicit HTTP 4xx does not retry a malformed/client request
- location remains available after all endpoints fail, so search can be retried without GPS
- rapid repeated taps do not create parallel searches, and the button always returns to its normal state
- no result
- invalid JSON
- special-character restaurant name
- invalid coordinates
- successful results still support selection, favorites and Google Maps links

## History
- anonymous today
- anonymous non-today save prompts for login before INSERT
- successful login automatically resumes the pending save
- failed or cancelled login preserves every form value
- expired token prompts for login again and resumes after success
- authenticated non-today save uses the existing RLS without schema changes
- password prompt
- authenticated history
- search
- single delete
- lock
- new record retains and displays side dish total; old record without value displays 0

## iPhone
- iPhone 16 Pro date size
- time size
- number keyboard
- cursor stability
- scrolling
- title keeps the main text style while the inline target version is smaller and gray, without horizontal scrolling. Verify the displayed version against the release target, or [Current State](CURRENT_STATE.md) when checking the current release.
- OSM loading, AbortController timeout and endpoint fallback work without JavaScript errors or a permanently disabled button
- all A/S/E/J/P payer controls remain touch-accessible independently of participant selection

## Release Gate
Run the complete offline suite and the relevant manual checks before release. Record known failures separately from passes and verify fixes against their reproduction cases.

## V4.0 Wallet
- migration 建立 A/S/E/J/P = 0，且 schema 沒有非負餘額 constraint
- A 與 E 分別儲值 1000；transaction amount/balance_after 正確且錢包互不影響
- A 150 以 wallet 結清 200 → -50；再儲值 500 → 450，receiver 不增加
- cash settlement 不產生 wallet transaction；method/time/status 正確
- 相同 settlement reference retry 只扣一次；快速點擊期間按鈕停用
- wallet rollback 新增 +amount reversal、不刪原交易；重送只加回一次
- 模擬 dining record update 失敗時 ledger 與 balance 全部 rollback
- adjustment 正負皆可、note 必填，調整後可為負
- 舊 settled/method missing 顯示未記錄且不報錯
- history 最新在前、最多 50 筆；首頁單次 request 顯示五人餘額
- regression：V3.8 小菜/個別/平均、V3.9 五狀態、V3.9.1 payer、V3.9.2 補登入、V3.9.3 Overpass fallback/504
- iPhone 16 Pro：summary wrap、44px 操作、負餘額與 loading/error state

## V4.0.1 UI Simplification
- 首頁 DOM 與視覺順序為新增用餐表單 → wallet summary → 今日紀錄
- wallet summary 顯示 A/S/E/J/P 正數、0、負數，窄螢幕自然換行且無 horizontal scrolling
- 「錢包管理」仍可進入儲值、調整與最近 50 筆交易明細
- 歷史紀錄沒有「全部以現金結清」，未結清 transfer 仍逐筆提供現金與付款者錢包
- 已結清 transfer compact 顯示狀態、cash/wallet/未記錄方式及日期，且不顯示未結清操作
- 取消 cash settlement 不改 wallet；取消 wallet settlement 仍透過 reversal RPC 加回款項
- regression：V3.8 小菜/個別/平均、V3.9 五狀態、V3.9.1 payer、V3.9.2 補登入、V3.9.3 Overpass fallback、V4.0 wallet/idempotency/reversal/負餘額

## V4.0.2 金額驗證回歸

- 平均或個別分攤總餐費 100、小菜 110 時，顯示上限提示、保留表單且無 POST。小菜 100、0 或空白均可正常儲存，空白保存為 0。
- 多人付款逐筆拒絕負數，即使加總相符或付款人未參與用餐。總餐費、小菜、個別主餐與多人付款也須拒絕負數、`NaN`、`Infinity` 和瀏覽器的無效輸入狀態。
- 零元及合法小數應送出正確 payload。使用 mock 登入驗證補登續存保留金額。
- 確認負餘額可結清、可儲值及可調整，且負數交易金額和 reversal 仍可處理。負向驗證應抓出移除小菜上限與付款驗證。

## V4.0.3 搜尋與手機版面回歸

- 單一成員代號涵蓋參與者、非零付款人、transfer 付款與收款方。驗證大小寫、空白、零元與舊欄位，以及餐廳名字中同字母不造成誤匹配。
- 一般文字核對中文、英文、日期與時間，並與結清篩選交叉測試。空白和無結果都要驗證。
- Chromium 與 WebKit 在 375、390、430px 驗證今日和歷史的完整長名稱、特殊字元與日期時間，並量測文字外框及頁面水平寬度。
- 相同寬度驗證正、負、零及 `numeric(14,2)` 邊界的錢包金額，確認數字完整而且位於小卡內。錢包管理的一般顯示一併回歸。

## V4.0.4 候選版本

V4.0.4 驗證 14 項 Phase 2D 重現、現金 RPC、方案 A、舊 PATCH／DELETE 防護、reference identity、撤銷來源、真實多連線與從 V4.0.3 upgrade。見 [DB 測試說明](../db-tests/README.md)。

### 正式預檢後的 V4.0.4 補修

合成帳務案例驗證補償的零帳務影響、無效或重複關聯、退款拒絕、目前 ACL 與歷史 ACL 的防護，以及合法 RLS／RPC 流程。正式 Auth/JWT 是獨立發布門檻。
