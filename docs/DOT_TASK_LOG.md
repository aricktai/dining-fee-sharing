# Dot 任務紀錄（Dining Fee Sharing）

本檔彙整由 Dot 發起、交辦或驗收的 Dining 任務，供 ChatGPT／Work／Codex 接手時查閱。每筆結果應註明日期、版本、工作範圍、證據、實際驗證環境、未驗證項目及下一步。先看 [CURRENT_STATE.md](CURRENT_STATE.md) 確認主線基準，再看本檔的候選變更；**未提交的本機結果不等於 GitHub CI、已合併或已發布**。不記錄正式交易明細、帳號資料、憑證或私人對話連結。

## 2026-12-08（台灣時間）｜V4.2 與 V4.3 發布前交接

| 基準或候選 | 核對的 HEAD | 同一提交的 Dining Regression CI |
| --- | --- | --- |
| `main`／V4.1 | `4fcf0aaecb53fb0b872d0de673f296a7652b7217` | [#60 通過](https://github.com/aricktai/dining-fee-sharing/actions/runs/47971621526) |
| [Draft PR #17](https://github.com/aricktai/dining-fee-sharing/pull/17)／V4.2 | `94df95f2d030746de5eaae72d91f9e171a5276b9` | [#61 通過](https://github.com/aricktai/dining-fee-sharing/actions/runs/47978823329) |
| [Draft PR #18](https://github.com/aricktai/dining-fee-sharing/pull/18)／V4.3 | `a25773db2e3fe1ee09b61bbe8484adedc571658d` | [#62 通過](https://github.com/aricktai/dining-fee-sharing/actions/runs/47993018822) |
| [Draft PR #15](https://github.com/aricktai/dining-fee-sharing/pull/15)／歷史交接 | `3c2830db5ea94d9f6397f737ea3909185f66da40` | [歷史 CI #57 通過](https://github.com/aricktai/dining-fee-sharing/actions/runs/47876075748) |

- #17 和 #18 各自以目前的 V4.1 為共同基準。離線使用 `git merge-tree` 模擬整合，結束碼為 1，有 10 個衝突路徑。包括 `index.html`、`e2e/helpers/mock-api.cjs`、`db-tests/run.cjs`、`db-tests/cases/concurrency.cjs` 及六個文件 `AGENTS.md`、`README.md`、`docs/CHANGELOG.md`、`docs/CURRENT_STATE.md`、`docs/DOT_TASK_LOG.md`、`docs/PROJECT_CONTEXT.md`。兩個候選分支均保持原狀，#15 留作歷史交接。
- 建議先發布 V4.2。先評審 `20261208000000_v42_shared_favorites.sql` 的公開名稱讀取、新增限制及群組改刪權限。本次比對未發現 #17 對目前主線的整合阻擋。V4.2 真正進入 `main` 後，讓 #18 同步該提交並整合兩套功能及測試，接續評審 `20261209000000_v43_history_edit.sql`。以更新後的候選重跑 Node.js、Mutation、Playwright、隔離 PostgreSQL 四階段 CI。
- V4.2 前端可先獨立回退，保留新增的資料庫物件及已儲存的地點。共用清單暫不可用時，手動輸入餐廳及記餐仍可用。V4.3 若退回舊前端，保留伺服器端版本檢查，暫停舊前端對已重算紀錄的結清，直到相容前端恢復。避免重放舊 migration 或放開直接更新權限。
- 候選 CI 沿用表中同一提交的證據，本輪未重跑。兩功能合併後的 CI、正式資料 API 與群組授權驗收尚未執行。實機 Safari 如需驗收，使用隔離資料。本次未存取正式 Supabase、共用正式後端的 Preview 或 Research。正式 migration、合併及發布均待獨立核准。

## 2026-12-08（台灣時間）｜V4.1 Draft 同步正式 V4.0.4

- 基準為已合併 #13 的 main `af92d4df0ea562b5b8f3b20e97e604af688d5f88`。[主線 CI #54](https://github.com/aricktai/dining-fee-sharing/actions/runs/47874712018) 是 V4.0.4 的證據。V4.1 同步前 `a719cb275256f673c362903f7ced6b6e44986cdb` 的結果另見 [CI #38](https://github.com/aricktai/dining-fee-sharing/actions/runs/47769852963)。
- 保留 V4.1 的四項候選變更。歷史頁「鎖定歷史」旁為沿用登入的「錢包管理」，頁首「今日用餐」和錢包管理頁自己的「今日」保留。首頁摘要只隱藏 P。今日現金與錢包結清在解鎖後重讀原紀錄，等待再次操作。新建平均分攤先捨去至整元，精確尾差由 A 承擔，原餐費、實付、舊紀錄與個別分攤維持原值。
- V4.1 的同提交 CI 與精確 head SHA 見 [Draft PR #16](https://github.com/aricktai/dining-fee-sharing/pull/16) 驗證區與 [Dining Regression CI](https://github.com/aricktai/dining-fee-sharing/actions/workflows/regression.yml)。差異限 V4.1，已發布 migration、正式資料與部署設定未變更。
- iPhone Safari 實機仍待驗收。使用者有可用且經核對只連合成後端的隔離網址時，依 [V4.1 實機檢查](../e2e/README.md#v41-iphone-safari-實機驗收) 執行；現有 Vercel Preview 共用正式後端。合併及發布待另行核准。

## 2026-12-06（台灣時間）｜GitHub 進度與發布關卡審查

- 已重新核對 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) HEAD `3e049876aad3868a2ab931ade32b0b1d6bab4ec7`、[Regression CI #11](https://github.com/aricktai/dining-fee-sharing/actions/runs/47632482698) 與同一 SHA 的 Preview，並校正 PR 說明；沒有變更程式碼或 PR #13 HEAD。
- [純文件 Draft PR #14](https://github.com/aricktai/dining-fee-sharing/pull/14) 在這輪文件更新**之前**的 HEAD 為 `eaf0c48b6e56095f45b24f3518ce155aca845212`，[CI #12](https://github.com/aricktai/dining-fee-sharing/actions/runs/47633310497) 通過。此輪新文件提交的結果請以 #14 的最新 Checks 為準；不沿用舊 SHA 的綠燈。
- 已把 [Dot 協作與用量暫停／續跑規則](CHATGPT_HANDOFF.md#dot-協作與交接) 和 [V4.0.4 發布檢查表](V4.0.4_RELEASE_GATE.md) 放進 #14。發布檢查表將 Auth／群組授權前移到正式 DDL 之前。未執行正式 Auth 或 Preflight，未碰正式資料庫。
- **下一步**：由使用者審查並決定是否合併 #14；合併後才同步 #13 與最新主線、核對新 SHA 的 CI，仍維持 Draft。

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
- 此段是推送前的隔離紀錄。GitHub CI 已在上方列出的新提交完成；正式 Supabase 群組權限與 iPhone Safari 實機仍未驗證。隔離測試只使用合成資料。
- **後續**：推送與正式 CI 查核已完成，結果見上方最新紀錄。
