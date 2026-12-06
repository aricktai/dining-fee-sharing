# ChatGPT ↔ Codex Handoff

## ChatGPT 提供
### Requested Change
精確描述要改什麼。

### Must Preserve
列出不可破壞的既有功能。

### Baseline
提供目前網站版本、已核對的 `main` commit 及相關文件。用 repository-relative paths 指定檔案。

### Delivery
使用 Windows Codex Local 從最新 `main` 建立開發分支，依 [Git 與 PR 流程](../AGENTS.md#41-local-development-and-pull-requests) 提交。指明使用者要在 Vercel Preview 驗收的操作，涉及資料寫入時附上測試資料範圍與環境，並遵守 [Preview 資料規則](../AGENTS.md#142-preview-and-test-data)。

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
