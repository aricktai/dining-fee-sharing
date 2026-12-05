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

- 指令完成後用 `npx playwright show-report` 查看 HTML 報告。失敗的 screenshot 及 trace 位於 `test-results/`。可用 `npx playwright show-trace <trace.zip>` 開啟特定 trace。
- 390px WebKit 的首頁、歷史和錢包管理截圖會附在測試報告。測試產物與依賴目錄由 Git 忽略。
- WebKit 模擬仍需搭配 iPhone Safari 實機驗收，尤其原生鍵盤、日期時間控制及實際權限提示。未對外部服務發出即時請求，也未用真實 PostgreSQL 驗證 RLS、原子性、並行、rollback 或 idempotency。Overpass 驗證包含 HTTP fallback 和載入狀態，未模擬實際 12 秒 timeout。

## V4.0.2 已知回歸失敗

這些案例在 Chromium 與 WebKit 都保留為必要測試，完整套件會回傳非零。

| 優先級與重現方式 | 預期 | V4.0.2 結果與修正方向 |
| --- | --- | --- |
| P2，歷史搜尋輸入成員 `E` | 只顯示含 E 的合成用餐紀錄 | JSON 欄位名稱也符合，結果還包含其他成員的紀錄。應搜尋明確的日期、餐廳與成員資料欄位。 |
| P2，375px 打開含 150 個以上連續字元名稱的今日紀錄 | 卡片文字換行，頁面無水平捲動 | 測到頁面捲動寬度 1361px。應允許紀錄標題在沒有空格時換行。 |
| P2，375px 顯示 999,999,999.99 的合成錢包餘額 | 顯示在對應成員的小卡內 | 金額右側超出小卡約 10px。應為大額文字配置足夠空間或可讀的換行規則。 |

以上為前端測試重現，修正由後續版本處理。Playwright 報告保留 screenshot 和 trace。
