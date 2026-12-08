# ChatGPT ↔ Codex Handoff

## ChatGPT 提供
### Requested Change
精確描述要改什麼。

### Must Preserve
列出不可破壞的既有功能。

### Baseline
提供目前網站版本、已核對的 `main` commit 及相關文件。用 repository-relative paths 指定檔案。

### Delivery
使用 Windows Codex Local 從已核對的最新 `main` 建立開發分支，依 [Git 與 PR 流程](../AGENTS.md#41-local-development-and-pull-requests) 提交。按提交核對 Vercel Preview 部署狀態。功能驗收使用合成資料和隔離後端。存取共用正式後端的 Preview 需要另行核准，見 [Preview 資料規則](../AGENTS.md#142-preview-and-test-data)。

### Acceptance Criteria
列出可測試的結果與範例。

## Codex 回報
```text
Version:
Changed files:
Changed functions:
Behavior:
Tests:
Regression:
Known limitations:
Docs updated:
Commit / PR:
Vercel Preview status / URL:
Pending user acceptance:
```

## 原則
文件是共同專案記憶。不要只依賴聊天上下文。

向 ChatGPT／Work 查詢最新任務結果時，請一併讀取 [Dot 任務紀錄](DOT_TASK_LOG.md)。其中的本機或隔離驗證不代表已合併、已部署或已通過正式 CI。

查詢候選版本時，先讀目前 Draft PR 及其連結的 Markdown，核對 HEAD 和對應 CI。主線基準以 GitHub `main` 為準，正式版本以實際部署提交和發行證據為準。

## Dot 協作與交接

### Continuous Execution Mode

- **在原對話立即接續。** Dot 確認需求、授權、專案範圍和驗收條件後，沿用既有 Windows Local Codex 對話。依授權接續修改、隔離測試、commit、push、開 Draft PR 與核對 CI。優先安排彼此獨立且未受阻的工作，自行修正授權範圍內可處理的失敗。一般通知不用等回覆。
- **追蹤依賴。** CI 有可用的完成事件就沿用原事件。其餘在當次短等、短查；需要跨出當次時，依可用機制短間隔追蹤。取得結果後接續或修正。已知有阻擋時記錄具體原因、待完成事項、恢復條件及可查時間。時間未明就標未知。只有需要本人決策、核准或操作時，才用「需要你確認」提出明確問句，由本人處理平台確認。
- **在安全點暫停與恢復。** 開始及主要里程碑前核對相同帳號／工作區用量。5 小時剩餘 **低於 8%**、週剩餘 **低於 3%**，或用量無法驗證時，在安全點暫停受影響的操作。用量未知時請 Dot 核對。保留分支、完整 HEAD、已改檔案、測試狀態、已完成的外部操作、下一步及可見的重設時間。兩窗達門檻且重新核對授權、HEAD 與工作樹後，從原對話恢復。
- **確認證據並交接。** 收尾核對 GitHub 的 HEAD、Draft／合併狀態、CI 及預覽 metadata。CI 若使用合成提交，先確認檔案樹與 HEAD 一致。把已驗、未驗、後續動作和可核對連結留在 [Dot 任務紀錄](DOT_TASK_LOG.md) 或對應 PR 說明，供 ChatGPT／Work／Codex 續作。純文件提交用該 PR 的 Checks 記證據。若候選堆疊在另一個未發布 PR 上，基礎發布後須核對實際 base 與差異，避免重帶已發布的 migration，並按新 HEAD 驗證。
- **保留原核准界線。** 建立 Draft PR 的授權僅涵蓋交付審查。合併、發布、正式唯讀查核、migration、資料操作、帳號綁定、補償及錢包餘額變動各須獨立核准。隔離測試限於合成資料和明確隔離的後端。遵守 [共用資料庫與 Research 邊界](../AGENTS.md#141-shared-supabase-database)，公開文件只保留可公開的證據。
