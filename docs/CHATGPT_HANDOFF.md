# ChatGPT ↔ Codex Handoff

## ChatGPT 提供
### Requested Change
精確描述要改什麼。

### Must Preserve
列出不可破壞的既有功能。

### Baseline
提供目前網站版本、已核對的 `main` commit 及相關文件。用 repository-relative paths 指定檔案。

### Delivery
使用 Windows Codex Local 從最新 `main` 建立開發分支，依 [Git 與 PR 流程](../AGENTS.md#41-local-development-and-pull-requests) 提交。核對 Vercel Preview 對應的提交與部署狀態。功能驗收使用合成資料和隔離後端。預覽若共用正式資料庫，存取須另行明確核准，並遵守 [Preview 資料規則](../AGENTS.md#142-preview-and-test-data)。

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

## Dot 協作與交接

- **沿用原對話。** Dot 交辦時列出範圍、驗收條件及授權。在原 Local Codex 對話接續每個已授權且可執行的步驟，包括修改、隔離測試、commit、push、建立 Draft PR、核對 CI 及修正範圍內可處理的失敗。
- **等待依賴。** 可由原事件喚起時沿用該事件。其餘先在當次短等，超出當次時採用可行的短間隔追蹤。確認下一次可查時間再回報，時間不明就標明未知。依可用機制安排追蹤，避免無故延至隔天或承諾即時回應。
- **處理阻擋。** 用量、離線、權限或待核准只暫停受影響的步驟，繼續可獨立完成且已授權的工作。說明已知原因、待辦、續跑條件及下次核查時間。確實需本人決策或核准時，用「需要你確認」提出明確問句。一般進度不用回覆，平台要求本人確認時由本人處理。
- **檢查用量與續跑。** 開始及主要階段前核對同一帳號與工作區的 Work/Codex 用量。5 小時剩餘 **低於 8%** 或週剩餘 **低於 3%** 時在安全點暫停。保留未提交變更，在原對話記錄分支、完整 HEAD、檔案、測試及其結果、已完成的外部操作、下一步與可見的重設時間。看不到用量時標「未知」並請 Dot 核對。兩窗皆達門檻後重新核對用量、HEAD、工作樹與授權再續跑。
- **保留可核對的 CI 證據。** 記錄 PR HEAD、Draft／合併狀態與 CI 連結。CI 若使用 GitHub 測試合成提交，先核對檔案樹相同再採用結果。沿用已適用於同一提交的證據，依實況標明仍在跑、未執行或留在本機的項目。任務結果寫入 [Dot 任務紀錄](DOT_TASK_LOG.md) 或 PR 說明。純文件記錄本身造成新提交時，該文件 PR 的 Checks 即可提供證據。
- **正式操作逐項核准。** 正式 migration、正式資料操作、共用帳號綁定、補償、錢包餘額變動、合併及發布各需另行核准。正式 Supabase 和共用正式後端的 Preview 都不屬於隔離測試範圍，正式唯讀預檢也須先確認授權。遵守 [共用資料庫規則](../AGENTS.md#141-shared-supabase-database)，公開文件僅記錄通用流程與合成證據。
