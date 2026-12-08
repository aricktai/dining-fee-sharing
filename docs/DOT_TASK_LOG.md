# Dot 任務紀錄（Dining Fee Sharing）

## V4.3 歷史分頁與編輯

- 基於已發布 V4.1 的 main `4fcf0aaecb53fb0b872d0de673f296a7652b7217`。V4.2 與其 migration 已由獨立 PR #17 使用。本支線只含歷史功能。若 #17 先合併，先同步主線並重跑 CI；若 V4.3 先發布，須同步並調整 #17 的版本順序。
- 歷史 API 仍由原有授權保護。以 ID 游標讀到空頁，不能把 API 上限當成全部。畫面以台北月份判定是否折疊已結清紀錄。上月仍有未結清、部分結清或不明時完整顯示；更早的這三種狀態也直接顯示。已結清或無需結清的較早紀錄維持日期、時間、ID 順序，逐次展開五筆。明確搜尋可比對全部歷史。
- Dining 成員可改餐廳名稱及私有備註。現金取消在既有資料不一定留下證據，所以 migration 前的紀錄只開文字編輯。migration 後由資料庫追蹤可證明從未結清的紀錄，首次結清或任何既往證據均永久封閉財務編輯。財務變更由伺服器以 V4.1 整數分、A 承擔尾差及個別小菜規則重算，前端顯示方向和金額並回送確認結果。
- 編輯與結清鎖住同一筆餐費資料，刪除沿用既有列鎖與保護。財務修改增加結清修訂號；舊用戶端的固定修訂號與過時頁面不能結清改過的條件。沒有當前修訂前的新函式呼叫不能直接改帳，備註由獨立 RLS 保護。發布前請核對有效權限、RPC schema cache、iPhone Safari、跨版本結清與合成並行。未改錢包商業邏輯、Research 或部署設定。
- 發布由 owner 另行批准後，先應用 Dining 專用 migration，驗證權限與 schema cache，再切換前端並通知重新整理。V4.1 對未編輯付款條件的紀錄仍可用。若須退回前端，可保留伺服器的修訂防護，已變更條件的結清需暫停至恢復新版。禁止以重跑較舊 migration 或直接重開 UPDATE 權限解除保護。正式資料與 iPhone 實機未納入本地測試。同提交的標準 CI 以 Draft PR Checks 為準。
- Windows 本機 Node 92/92、前端 Mutation 8/8、localhost 合成 PostgreSQL 17.12 為 153/153，包含升級、編輯與結清／刪除的競爭。Edge 桌面與手機尺寸 55 項符合預期，含一項預期網路攔截；瀏覽器覆蓋月界、五筆展開、仍未結清列、只改文字、取消預覽與改過餐費的結清修訂號。

本檔彙整由 Dot 發起、交辦或驗收的 Dining 任務，供 ChatGPT／Work／Codex 接手時查閱。每筆結果應註明日期、版本、工作範圍、證據、實際驗證環境、未驗證項目及下一步。先看 [CURRENT_STATE.md](CURRENT_STATE.md) 確認主線基準，再看本檔的候選變更；**未提交的本機結果不等於 GitHub CI、已合併或已發布**。不記錄正式交易明細、帳號資料、憑證或私人對話連結。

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
