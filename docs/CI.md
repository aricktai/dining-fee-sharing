# GitHub Actions CI

[Dining Regression CI](../.github/workflows/regression.yml) 在單一標準 GitHub-hosted `ubuntu-latest` runner 上執行。固定 job 與 check 名稱為 `regression`。Repository 維持 public，這份 workflow 未啟用付費 runner。維護者已啟用 Protect main ruleset。唯讀核對顯示它涵蓋預設分支、要求 PR 和 `regression` 成功、要求與目標分支同步且無 bypass actors。

## 觸發與資源

- 目標為 `main` 的 PR 在開啟、更新 commit、重新開啟及標記 Ready for Review 時執行，涵蓋草稿 PR。外部 fork PR 沿用 GitHub 的人工核准機制。
- Push 只在 `main` 執行。Workflow 合併進預設分支後，可在 GitHub 的 Actions 頁面用 **Run workflow** 手動啟動。
- 依 workflow、事件及 PR 編號或 branch ref 分組。相同分組的新執行會取消未完成的舊執行。Job 最長 20 分鐘。
- 官方 Actions 以完整 SHA 固定，YAML 註明版本。Token 權限只有 `contents: read`，checkout 不保留 Git 憑證。CI 無需 repository secrets。

## 執行與判讀

本機可執行 `npm ci`、`npx playwright install chromium webkit`，再執行 `npm run test:all`。GitHub runner 使用 Node.js 24.x、`npm ci`、依 lockfile 的 npm cache，並用 `npx playwright install --with-deps chromium webkit` 準備 Linux 瀏覽器與系統依賴。

在 PR 的 **Checks** 或 **Actions** 開啟 `regression`，查看 Node.js Regression、Mutation Testing 與 Playwright Browser Tests 各步驟的 log 和 Summary。Phase 2D 在同一 job 使用 PostgreSQL 17.11 service container，執行 `npm run test:db`。測試使用獨立 DB 與原 migrations，DB FAIL 或 BLOCKED 會使 `regression` 失敗。見 [DB Test 說明](../db-tests/README.md)。Node.js 確認沒有跳過或 TODO。Playwright 檢查三個既有專案均有通過案例且沒有跳過、重試或非預期失敗，並將兩個網路隔離負向驗證單獨統計。套件增加案例時可直接納入執行。

Playwright 失敗時，下載 **playwright-diagnostics** 並開啟其中的 HTML report，或用 `npx playwright show-trace <trace.zip>` 檢查重現。報告保存 7 天，成功時只保留 log 與 Summary，缺少診斷檔時原測試失敗仍會保留。若是安裝或啟動失敗，先查看該步驟的 log。

測試使用 loopback 與合成 REST、Auth、RPC 和 Overpass。與 [Playwright 說明](../e2e/README.md#測試隔離) 相同的瀏覽器隔離適用。正式 Supabase 與任何部署網址均不作為測試目標，資料範圍依 [AGENTS.md §14.2](../AGENTS.md#142-preview-and-test-data)。

## V4.0.4 候選版本

V4.0.4 DB step 於同一個隔離 PostgreSQL 17.11 instance 的專用資料庫分別驗證 fresh schema 與 V4.0.3 upgrade。原 Required Check regression 不變。
