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

查詢尚未合併的候選版本時，先讀對應最新 Draft PR 的說明與它指向的 Markdown，核對 PR HEAD 與同一提交的 CI；只用 `main` 文件核對主線基準，正式部署另看部署所用版本與提交。若只讀 `main` 上的任務紀錄，可能看不到仍在 Draft PR 的工作。

## Dot 協作與交接

- **單一入口。** Dot 整理需求、範圍、驗收條件與授權後交辦；已有指定 Local Codex 對話就續用，不另開替代任務。迭代、測試和可在授權內解決的問題自行處理。會影響權限、對外寫入或正式環境且未授權時先停；強制本人確認不得代按或繞過。必須由使用者決定時用「需要你確認」加明確問句；純回報標「不用回覆」。
- **檢查剩餘用量。** 開始及大型測試、提交推送等主要階段前，確認同一帳號／工作區的 Work/Codex 剩餘額度。5 小時剩餘 **低於 8%**，或週剩餘 **低於 3%**，不展開新步驟，在下一個安全點暫停。看不到額度就標「未知」，請 Dot 核對，不能猜數字或混用個人和 Business 額度。
- **安全續跑。** 在原對話留下任務範圍、分支／HEAD、已改檔案、已跑測試、尚未完成或失敗的步驟、已發生的外部操作、下一個確切步驟，以及可見的額度／重設時間。保留未提交修改，不為了存進度而自動提交、推送或部署。兩個額度都回到門檻（5 小時至少 8%、週至少 3%）後，先核對原授權、最新 HEAD 與工作樹，再從原對話續跑；避免重覆推送或重跑已完成且仍適用的步驟。不將憑證、正式交易明細或私人連結寫入公開 Repo。
- **收尾查核。** 先讀 GitHub 的最新 PR HEAD、Draft／合併狀態與同一 SHA 的 CI、Preview，再更新 [DOT_TASK_LOG.md](DOT_TASK_LOG.md)，記錄日期、版本、實測證據、未驗證項目與下一步。若 CI 還在跑或改動仍留本機，照實標註，不沿用舊 SHA 的綠燈。若紀錄本身造成新的純文件提交，不必為了記錄該文件提交的 CI 再寫一次；看該文件 PR 的 Checks 即可。
- **發布獨立核准。** 先審文件 PR，使用者決定是否合併。之後才同步候選 PR 到最新 `main`，再核對新 SHA 的 CI。正式 Auth、遷移與發布關卡見 [V4.0.4 發布檢查表](V4.0.4_RELEASE_GATE.md)。
- **堆疊 PR。** 若候選 PR 疊在另一條候選分支上，先讓基礎版本完成核准並發布，再確認上層 PR 的實際 base 與變更清單。即使 GitHub 已自動切換 base，仍要檢查 squash／rebase 後是否顯示已發布的變更；有重複時，只將上層功能的提交重放到當時的 `main`。確認差異未帶入已發布的 migration，並以新的確切 HEAD 重跑完整 CI。
