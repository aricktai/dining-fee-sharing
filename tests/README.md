# Dining Record 離線回歸測試

從 repo 根目錄執行，已在 Windows Node.js `24.21.0` 驗證。測試不需安裝套件、啟動伺服器或提供憑證。

```sh
node --test
node tests/verify-mutations.cjs
```

`node --test --test-reporter=spec` 可顯示各案例的結果。可用 `node --test tests/wallet.test.cjs` 等指令單獨檢查某類案例。

[Dining Regression CI](../docs/CI.md) 在 Linux 分開執行 Node.js、Mutation Testing 與 Playwright，並在 `regression` check 顯示各階段結果。

## 測試分工

| 檔案 | 涵蓋 |
| --- | --- |
| `syntax.test.cjs` | 內嵌腳本語法、主要 DOM 入口、首頁區塊順序、HTML 與 [CURRENT_STATE.md](../docs/CURRENT_STATE.md) 版本一致性 |
| `split.test.cjs` | 1～5 人、平均與個別分攤、固定順序分配餘分、零元、小菜、參與者變更、差額和儲存檢查 |
| `payment.test.cjs` | 單人與多人付款、預設 S、非參與者付款、即時差額、轉帳淨額與金額守恆 |
| `settlement.test.cjs` | 五種狀態、舊紀錄顯示與篩選、現金結清與取消、欄位缺失時 fallback |
| `wallet.test.cjs` | 各人餘額顯示、負餘額結清預覽、儲值、reversal、reference key、wallet cycle、mock 失敗和前端重複操作防護 |
| `amount-validation.test.cjs` | V4.0.1 問題重現、小菜上限、非法數值、合法付款、表單保留及補登後續存 |
| `history-search.test.cjs` | V4.0.3 成員與一般文字搜尋，涵蓋非零付款、transfer 雙方、零元及不完整舊資料 |

每個測試用獨立 `node:vm` 載入根目錄 `index.html` 的原始腳本。載入器只換成合成的 API 設定並移除最後的自動初始化呼叫，由案例控制何時執行原始函式。DOM、storage、對話框與 fetch 使用最小 stub。只有事先排入的測試 origin、HTTP method 與路徑可得到 mock 回應。應用程式即使捕捉了錯誤，測試結束時仍會核對是否有非預期的請求。

負向驗證會先確認個別案例在原始腳本上通過，再只在子程序的 VM 記憶體內丟棄小菜餘分、把舊紀錄改成未結清、禁止負餘額結清、嘗試外部 origin，以及移除小菜上限與付款驗證。指令要求各變異都被對應測試偵測，過程不改寫 `index.html`。

## V4.0.1 問題重現（已於 V4.0.2 修正）

| 重現條件 | 目前預期 | V4.0.1 VM 中觀察到的結果 |
| --- | --- | --- |
| 平均分攤，總餐費 100 元，小菜 110 元 | 小菜是總餐費的一部分，儲存前拒絕 | 送出 `total: 100`、`side_dish_total: 110` |
| A、S 平均分攤 100 元，選多人付款並輸入 A = −10、S = 110 | 金額輸入下限為 0，儲存前拒絕 | 送出負數付款，並產生 A → S 60 元的轉帳 |

V4.0.2 在 `saveRecord()` 送出前執行兩項驗證。原始案例保留為正式回歸測試，要求出現錯誤提示、表單保留且無用餐紀錄 POST。正式資料庫是否另有約束需在隔離環境查證。

## 其餘驗收

真實瀏覽器操作由獨立的 [Phase 2B Playwright suite](../e2e/README.md) 執行，仍以合成 API 為資料來源。iPhone Safari 的實機輸入與觸控依 [TEST_PLAN.md](../docs/TEST_PLAN.md) 驗收。實際 PostgreSQL 的 wallet 扣款、收款方餘額、交易原子性、rollback、RLS、concurrency 與 idempotency 留待隔離資料庫測試。測試資料使用規則見 [AGENTS.md](../AGENTS.md#142-preview-and-test-data)。

## V4.0.4 候選版本

V4.0.4 現金測試改查目標 RPC、取消時的 settled_at、成功後重新讀取、conflict 更新及拒用全量 PATCH。實際資料庫行為由獨立 DB suite 驗證。
