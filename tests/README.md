# Dining Record 離線回歸測試

從 repo 根目錄執行，已在 Windows Node.js `24.21.0` 驗證。測試不需安裝套件、啟動伺服器或提供憑證。

```sh
node --test
node tests/verify-mutations.cjs
```

`node --test --test-reporter=spec` 可顯示各案例的結果。完整套件包含下列已知失敗案例，所以 V4.0.1 會回傳非零。可用 `node --test tests/wallet.test.cjs` 等指令單獨檢查某類案例。

## 測試分工

| 檔案 | 涵蓋 |
| --- | --- |
| `syntax.test.cjs` | 內嵌腳本語法、主要 DOM 入口、首頁區塊順序、HTML 與 [CURRENT_STATE.md](../docs/CURRENT_STATE.md) 版本一致性 |
| `split.test.cjs` | 1～5 人、平均與個別分攤、固定順序分配餘分、零元、小菜、參與者變更、差額和儲存檢查 |
| `payment.test.cjs` | 單人與多人付款、預設 S、非參與者付款、即時差額、轉帳淨額與金額守恆 |
| `settlement.test.cjs` | 五種狀態、舊紀錄顯示與篩選、現金結清與取消、欄位缺失時 fallback |
| `wallet.test.cjs` | 各人餘額顯示、負餘額結清預覽、儲值、reversal、reference key、wallet cycle、mock 失敗和前端重複操作防護 |
| `known-issues.test.cjs` | V4.0.1 的兩項既有金額驗證缺口 |

每個測試用獨立 `node:vm` 載入根目錄 `index.html` 的原始腳本。載入器只換成合成的 API 設定並移除最後的自動初始化呼叫，由案例控制何時執行原始函式。DOM、storage、對話框與 fetch 使用最小 stub。只有事先排入的測試 origin、HTTP method 與路徑可得到 mock 回應。應用程式即使捕捉了錯誤，測試結束時仍會核對是否有非預期的請求。

負向驗證會先確認個別案例在原始腳本上通過，再只在子程序的 VM 記憶體內丟棄小菜餘分、把舊紀錄改成未結清、禁止負餘額結清，並另外嘗試外部 origin。指令要求各變異都被對應測試偵測，過程不改寫 `index.html`。

## V4.0.1 已知失敗

| 重現條件 | 預期 | VM 中觀察到的結果 |
| --- | --- | --- |
| 平均分攤，總餐費 100 元，小菜 110 元 | 小菜是總餐費的一部分，儲存前拒絕 | 送出 `total: 100`、`side_dish_total: 110` |
| A、S 平均分攤 100 元，選多人付款並輸入 A = −10、S = 110 | 金額輸入下限為 0，儲存前拒絕 | 送出負數付款，並產生 A → S 60 元的轉帳 |

第一項會產生小菜超過總額的紀錄。第二項雖然付款合計相符，仍會讓負數付款改變淨額及結清金額。兩項都是前端可重現的儲存驗證缺口。後續可在 `saveRecord()` 送出前檢查小菜不超過總額，並檢查每筆付款為非負金額。上述請求只送到 mock，正式資料庫是否另有約束需在隔離環境查證。

## 其餘驗收

iPhone Safari 的畫面、輸入及觸控，定位、附近餐廳、常用地點，以及完整的登入、補登與歷史操作仍依 [TEST_PLAN.md](../docs/TEST_PLAN.md) 驗收。實際 PostgreSQL 的 wallet 扣款、收款方餘額、交易原子性、rollback、RLS、concurrency 與 idempotency 留待隔離資料庫測試。Mock 套件只核對前端送出的請求、參數、狀態及回應處理。測試資料使用規則見 [AGENTS.md](../AGENTS.md#142-preview-and-test-data)。
