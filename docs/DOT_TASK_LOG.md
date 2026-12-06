# Dot 任務紀錄（Dining Fee Sharing）

本檔彙整由 Dot 發起、交辦或驗收的 Dining 任務，供 ChatGPT／Work／Codex 接手時查閱。每筆結果應註明日期、版本、工作範圍、證據、實際驗證環境、未驗證項目及下一步。先看 [CURRENT_STATE.md](CURRENT_STATE.md) 確認主線基準，再看本檔的候選變更；**未提交的本機結果不等於 GitHub CI、已合併或已發布**。不記錄正式交易明細、帳號資料、憑證或私人對話連結。

## 2026-12-06（台灣時間）｜Draft PR #13 更新與正式 CI

**最新狀態：V4.0.4 補修已推送到既有 Draft PR #13，GitHub CI 通過，未合併。** 已核對 [PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 的最新候選提交 `3e049876aad3868a2ab931ade32b0b1d6bab4ec7` 是前次遠端提交的下一個 commit。

- [Dining Regression CI #11](https://github.com/aricktai/dining-fee-sharing/actions/runs/47632482698) 在該 commit 的 `regression` 通過。Node.js 73/73、前端 Mutation 8/8、Playwright 90 項符合預期（含 2 項預期網路攔截），CI Docker PostgreSQL 17.11 為 136/136 通過。
- 同一 SHA 的 [Vercel Preview](https://vercel.com/at-w-personal/dining-fee-sharing/8FxTPUmDFHx1PP7VdVf2G5vH5GiR) 狀態為 READY。Preview 不是正式發布。
- 這一輪未更新正式站、未連正式資料庫，未執行 migration 或補償。正式 Supabase 群組登入與存取權限、iPhone Safari 實機仍待驗證；是否解除 Draft 或合併另行決定。

## 2026-12-06（台灣時間）｜V4.0.4 Production Preflight Findings Resolution（推送前隔離驗收）

**推送前狀態：本機補修完成，合成資料隔離測試通過。** 此筆純文件紀錄不含候選程式碼。主線基準仍為 V4.0.3；[Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 先前的 CI 對應 `3c5b86b0407eb97b4feed97c8c3a0321deacadf7`，不涵蓋本次未提交差異。

- **Local Codex 補修**：限制用餐表的直接存取權限；新增人工補償的稽核關聯，不改寫原帳本或餘額，防止已補償扣款再次退款。
- **Dot 本機複驗**：Node.js 73/73 通過、前端 Mutation 8/8 通過。
- **Dot 隔離雲端複驗**：PostgreSQL 17.11 共 136/136 通過，包括全新安裝、V4.0.3 升級、併發、14 項新增補償與權限案例。沿用專案 SQL、案例及斷言，以一次性的 loopback 測試資料庫執行；未使用 CI 的 Docker 服務。
- **瀏覽器複驗**：Playwright 1.65.2 的 90 項均符合預期：Chromium 桌面 33 項、Chromium 手機模擬 11 項、WebKit 手機模擬 44 項功能測試通過；另外 2 項驗證外部連線會被攔截。Chromium 使用 Debian 提供的瀏覽器套件，非 CI 的指定瀏覽器二進位。
- **尚未驗證**：新差異對應的 GitHub CI、正式 Supabase 的群組登入及存取權限、iPhone Safari 實機。隔離測試只用合成資料，未執行正式 migration、補償、退款或部署。
- **後續**：推送與正式 CI 查核已完成，結果見上方最新紀錄。
