# Phase 2B 瀏覽器回歸測試

在 repository 根目錄執行。Playwright 是開發依賴，正式網站仍可直接發布 `index.html`。Windows 已使用 Node.js 24 驗證。

```sh
npm ci
npx playwright install chromium webkit
node --test
node tests/verify-mutations.cjs
npm run test:e2e
npm run test:all
```

`npm run test:all` 依序執行 Node 回歸、mutation 與瀏覽器測試。任一必要測試失敗即回傳非零。安裝完成後，測試只需要 loopback 和本機檔案。若只需要查某個瀏覽器，可執行 `npm run test:e2e -- --project=webkit-mobile`。Linux 如缺少瀏覽器系統套件，可在有權限的測試主機依 [Playwright 官方安裝指引](https://playwright.dev/docs/browsers) 安裝。同一套件保留三個專案，WebKit 無法啟動時應回報為阻擋項目。

| 專案 | 測試內容 |
| --- | --- |
| `chromium-desktop` | 首頁儲存及 payload、金額驗證、歷史與合成登入、wallet、定位與 Overpass fallback、網路隔離 |
| `chromium-mobile` | 375、390、430px 的表單、歷史、錢包、modal 與水平溢出 |
| `webkit-mobile` | 同時重跑主要功能流程及 375、390、430px 版面檢查 |

## 測試隔離

`helpers/server.cjs` 為每個 worker 自動配置一個空閒的 127.0.0.1 port，結束時關閉自己建立的伺服器。它讀取根目錄 `index.html`，只在回應中換入合成的 Supabase URL、公開測試 key 和登入信箱，正式檔不會被寫入。

`helpers/browser-fixture.cjs` 在瀏覽器 context 安裝攔截，再進行任何導覽。只放行本機根頁面。已配置的 REST、Auth、RPC 與 Overpass 請求由 mock 回應，其他 HTTP 與 WebSocket 請求被阻擋並在 teardown 使案例失敗，即使應用程式捕捉錯誤。相同規則涵蓋 popup，並搭配封鎖 service worker、限制 WebRTC 與 WebTransport，以及拒轉送的 loopback proxy。錢包、交易、餐廳及登入皆來自 `fixtures/data.cjs` 的獨立合成資料。

網路負向案例會先證明外部 fetch、popup 和 WebSocket 都被阻擋，才把 teardown 的失敗標為預期。若攔截失效，或 teardown 未因非預期請求失敗，套件就會回傳失敗。這個預期失敗專用於檢查測試架構。

## 報告與後續驗收

GitHub 的 [Dining Regression CI](../docs/CI.md) 用相同的三個 Playwright projects 與既有隔離環境測試。Playwright 失敗時，Actions run 提供診斷 artifact，保留 7 天。

- 指令完成後用 `npx playwright show-report` 查看 HTML 報告。失敗的 screenshot 及 trace 位於 `test-results/`。可用 `npx playwright show-trace <trace.zip>` 開啟特定 trace。
- WebKit 的 390px 首頁、歷史及錢包管理，375px 完整長名稱與正負大額餘額，以及搜尋成員 E 的結果，皆附在測試報告。測試產物與依賴目錄由 Git 忽略。
- WebKit 模擬仍需搭配 iPhone Safari 實機驗收，尤其原生鍵盤、日期時間控制及實際權限提示。未對外部服務發出即時請求，也未用真實 PostgreSQL 驗證 RLS、原子性、並行、rollback 或 idempotency。Overpass 驗證包含 HTTP fallback 和載入狀態，未模擬實際 12 秒 timeout。

## V4.0.2 問題重現與 V4.0.3 修正

原始六個失敗案例在 Chromium 與 WebKit 都保留為必要測試。V4.0.3 補測成員搜尋搭配結清篩選、三種手機寬度的紀錄標題和日期，以及正、負、零與資料模型邊界的完整餘額。

| 重現方式 | V4.0.2 結果 | V4.0.3 修正 |
| --- | --- | --- |
| 歷史搜尋輸入成員 `E` | JSON 欄位名稱也匹配，6 筆資料全部出現 | 只顯示符合的參與者、非零付款人或 transfer 雙方 |
| 375px 打開含 150 個以上連續字元名稱的今日紀錄 | 頁面捲動寬度 1361px | 餐廳名稱完整換行，今日與歷史皆適用 |
| 375px 顯示 999,999,999.99 的合成錢包餘額 | 金額右側超出小卡約 10px | 小卡保留金額所需最小寬度，由外層重新換行 |

Playwright 將網路負向驗證的預期失敗計入符合預期的案例。交付報告另列一般通過、預期失敗和非預期失敗。

## V4.0.4 候選版本

V4.0.4 wallet mock 使用現金結清 RPC；測試仍驗證未產生錢包異動與 UI 切換，並確認目標 payload、重新讀取和刪除保護。所有 browser network isolation 規則維持。

## V4.1 iPhone Safari 實機驗收

Playwright 在 Chromium 與 WebKit 使用隔離合成資料。實機驗收需使用既有、已確認只連合成後端的隔離測試網址。若沒有這樣的網址，保留為待驗收。Vercel Preview 使用正式 Supabase，請勿在其中執行下列案例。

- 歷史頁解鎖後，點「鎖定歷史」旁的「錢包管理」，確認沿用登入。再由頁首「今日用餐」返回。確認首頁只有 A／S／E／J，管理頁仍有 P。
- 今日用一筆合成待付款分別驗證現金與錢包結清。首次點按應提示登入，登入後回到原筆並等待再點。錢包確認可取消；成功後今日狀態與摘要更新，今日頁無刪除或取消結清入口。
- 新建平均餐費 100.50 元，三位用餐者不含 A，輸入單一及多人付款。確認每位用餐者 33 元，A 負擔 1.50 元。核對預覽與合成紀錄回讀。操控金額的鍵盤、游標與日期時間欄位在直向畫面正常。
