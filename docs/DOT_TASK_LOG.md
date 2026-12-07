# Dot 任務紀錄（Dining Fee Sharing）

本檔彙整由 Dot 發起、交辦或驗收的 Dining 任務，供 ChatGPT／Work／Codex 接手時查閱。每筆結果應註明日期、版本、工作範圍、證據、實際驗證環境、未驗證項目及下一步。先看 [CURRENT_STATE.md](CURRENT_STATE.md) 確認主線基準，再看本檔的候選變更；**未提交的本機結果不等於 GitHub CI、已合併或已發布**。不記錄正式交易明細、帳號資料、憑證或私人對話連結。

## 2026-12-08（台灣時間）｜V4.0.4 已正式發布

- [PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 合併提交 `af92d4df0ea562b5b8f3b20e97e604af688d5f88`；合併前 [CI #53](https://github.com/aricktai/dining-fee-sharing/actions/runs/47873794457) 完整通過。
- 正式 Migration、共用登入綁定與單筆稽核關聯已核對；錢包及帳本未因補登變動。Vercel 已在同一提交正式部署，兩個正式公開網頁均讀回 V4.0.4。未在正式站寫入交易做測試。
- [發布證據](https://github.com/aricktai/dining-fee-sharing/blob/0bb56388e7e20fb4e033d552c6d4260026731e30/docs/V4.0.4_RELEASE_READINESS.md)。V4.1 [PR #16](https://github.com/aricktai/dining-fee-sharing/pull/16) 仍是 Draft，不包含在本次發布。

## 2026-12-07（台灣時間）｜V4.0.4 正式共用帳號相容性通過

- 已審查一次性本機工具，使用者私下操作正式 Auth 並回報 `compatible: true`；不需再驗證相同帳號。這是正式身分相容性證據，不代表新版資料庫已綁定或發布。
- [發布檢查表](https://github.com/aricktai/dining-fee-sharing/blob/05e45e58fa47670cfed12efd624453eddb5a9176/docs/V4.0.4_RELEASE_READINESS.md)。接下來在獲准後重跑正式 Dining 唯讀預檢，確認發版前的狀態；Migration、綁定、補償與發布仍是分開核准的關卡。

## 2026-12-07（台灣時間）｜生效規格：V4.1 平均分攤捨去，尾差由 A 負擔

- [V4.1 四項有效需求與驗收](V4.1_REQUIREMENTS.md) 取代所有較早的進位規則。100 元三人基本各 33；A 補 1 元，A 若有用餐則合計應付 34。單一／多人代墊一致，原始帳務值及歷史不重算。
- 已由既有本機 Codex 整合兩支線，提交並推送 [V4.1 Draft PR #16](https://github.com/aricktai/dining-fee-sharing/pull/16)，HEAD `a719cb275256f673c362903f7ced6b6e44986cdb`，暫以 V4.0.4 Draft #13 為 base，功能差異獨立審閱。
- [GitHub Actions #38](https://github.com/aricktai/dining-fee-sharing/actions/runs/47769852963) 對應相同 HEAD，四階段均通過：Node.js 89/89、Mutation 8/8、Playwright 96 項（94 項功能＋2 項預期的網路隔離負向驗證）、隔離 PostgreSQL 17.11 145/145。手機瀏覽器為自動化模擬，未做 V4.1 iPhone Safari 實機驗收。
- 本次涵蓋歷史頁錢包管理入口、首頁只隱藏 P 的錢包卡、今日現金與錢包結清，以及新平均分攤；整除、單人、零元、小於人數、含小數、A 不在場／未代墊與原始帳務保留均列入規格與回歸。V4.0.4 仍先發布；待正式上線後將 #16 對齊當時的 `main` 並重跑完整 CI。不因此開放正式操作、合併或發布。
- [V4.0.4 正式發布準備與安全驗證](V4.0.4_RELEASE_READINESS.md)：重核同 SHA 的候選 CI 與正式部署狀態；後續正式 Auth 結果見上方，既有唯讀預檢未寫入。正式上線仍須另外授權。

> 下方是歷史證據；與新版規則矛盾的內容或測試不可作為開發及發布口徑。

## 2026-12-07（台灣時間）｜兩條開發支線的隔離瀏覽器補測

> 歷史紀錄：此段若提及進位或差額歸 A 收取，已經被 [V4.1 新規格](V4.1_REQUIREMENTS.md) 取代。

- 依一次性授權，只轉入兩支線共七份必要前端及瀏覽器測試差異，已逐檔核對與本機一致。所有驗證以合成資料及模擬服務執行，不連正式後端。
- **隔離 Chrome 操作通過。** A：首頁錢包只顯示 A、S、E、J；從已解鎖的歷史頁可直接到錢包管理、不需重複登入，管理頁仍有五人。B：未登入在今日紀錄點結清，解鎖後留在該筆且未自動寫入；重新操作可現金結清，或確認後只扣一次模擬錢包。多人平均分攤案例原餐費 100 元，三人各 34 元，未用餐且未代墊的 A 收取差額 2 元；儲存後仍可核對原餐費及轉帳。
- **完整 Playwright／WebKit 未驗收。** 命令列瀏覽器因雲端執行限制及啟動依賴未能執行到功能斷言。上述結果為隔離 Chrome 實際操作，不是整套測試通過，也不是新功能的 iPhone 實機驗收。本輪未跑 PostgreSQL。暫存副本、依賴、測試報告及預覽已移除。
- [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 的 HEAD 仍是 `4be2445dc5e6d73f677b9ed39da9aa8683b3a076`，[CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005) 成功但不涵蓋兩支線本機改動。未提交或推送功能、未合併或發布。

## 2026-12-07（台灣時間）｜多人代墊進位差額本機實作完成

> 歷史紀錄：此段若提及進位或差額歸 A 收取，已經被 [V4.1 新規格](V4.1_REQUIREMENTS.md) 取代。

- 多人代墊的新建平均分攤向上取整；差額計入 A，不論 A 是否用餐或代墊。A 若本來有應付，先抵減其淨應付，不產生自己轉給自己的明細。保留原總餐費及實際代墊值；沒有尾差就不另列。單一代墊、個別分攤及舊紀錄不變。
- 核對本機輸出：Node.js 84/84、Mutation 8/8、diff 檢查通過。覆蓋 A 未代墊且未用餐、A 用餐但未代墊、A 有代墊與整除的情況。環境缺瀏覽器執行檔與 Docker，未重跑 Playwright／PostgreSQL。
- 變更仍在本機候選支線，未提交、推送或發布。[Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 維持 `4be2445dc5e6d73f677b9ed39da9aa8683b3a076`，[CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005) 成功但不包含未提交的功能。未改 SQL、正式 Supabase 或 Research。

## 2026-12-07（台灣時間）｜多人代墊進位差額：規則已確認

> 歷史紀錄：此段若提及進位或差額歸 A 收取，已經被 [V4.1 新規格](V4.1_REQUIREMENTS.md) 取代。

- 使用者決定：新建「平均分攤」且多人代墊時，向上取整產生的差額**固定由 A 收取，即使 A 沒有代墊**。原餐費與各人實際代墊金額保持不變；單一代墊、個別金額與既有紀錄不變。
- 已在既有本機支線開始續作；此時尚未驗證新規則，未提交功能、推送、發布或修改正式環境。

## 2026-12-07（台灣時間）｜四項手機與分攤改進：本機部分完成

> 歷史紀錄：此段若提及進位或差額歸 A 收取，已經被 [V4.1 新規格](V4.1_REQUIREMENTS.md) 取代。

- A（主線基準 `ed996d94490b3b4f2fb3d8aa1adaa1c2673f4028`）：歷史頁可直達錢包管理，不失去頁首的「今日用餐」；首頁摘要只隱藏 P。Local Codex 回報 Node.js 72/72、Mutation 6/6。
- B（候選基準 `4be2445dc5e6d73f677b9ed39da9aa8683b3a076`）：今日頁支援逐筆現金／錢包結清；登入後重新定位、須再確認，不自動扣款；取消和刪除留在歷史頁。新建平均分攤在單一付款模式向上取整，保留原餐費，明示進位差額。Local Codex 回報 Node.js 80/80、Mutation 8/8。
- **多人付款尾差歸屬待決策。** 目前不擅自更改多人同時代墊時的分攤規則。Playwright 已列出案例，因本機缺測試瀏覽器未執行；B 的 PostgreSQL 未執行，本機缺 Docker。
- 已核對兩個工作樹分開，未提交、推送、上線或改正式後端。[Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 仍是原候選，同提交 [CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005) 成功，**不涵蓋未提交的新功能**。

## 2026-12-06（台灣時間）｜手機操作與平均分攤：確認需求（開發中）

> 歷史紀錄：此段若提及進位或差額歸 A 收取，已經被 [V4.1 新規格](V4.1_REQUIREMENTS.md) 取代。

| 項目 | 已確認需求與驗收條件 |
| --- | --- |
| 歷史頁導覽 | 將「鎖定歷史」旁的「今日」換成「錢包管理」。保留上方的「今日用餐」入口；已解鎖時前往錢包不要求重複登入。 |
| 首頁錢包摘要 | 只隱藏 P 的錢包餘額卡片；其他頁面照舊。不改 P 的資料、餘額、用餐或付款資格。 |
| 今日紀錄結清 | 在首頁每筆待付款明細提供「現金」與「錢包」結清，走新版受保護的結清流程。未登入先解鎖，回到原紀錄再確認，不因登入自動扣款；不新增首頁刪除功能。結清後更新顯示。 |
| 平均分攤向上取整 | 只對新建「平均分攤」的每人應付金額無條件進位到整元，實際應付亦照此計算。例如 100 元、3 人，每人 34 元、應付合計 102 元，原餐費仍記 100 元，不把進位差額分回去。個別金額及既有紀錄不變。多人代墊若需決定尾差由誰收取，另列為待確認，不擅自修改原始付款金額。 |

前兩項從主線獨立開發；後兩項以 V4.0.4 候選為基礎，另開本機開發分支，不混入 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13)。以上是需求與驗收口徑，**不是已完成、已合併或已發布的功能**。正式版本及資料庫不變。

## 2026-12-06（台灣時間）｜iPhone Safari 隔離實機驗收通過

- 使用者回報三項皆通過：新增今日用餐紀錄、以合成帳號解鎖歷史、以預載合成紀錄完成現金結清並取消。新增紀錄與預載結清紀錄是不同資料，重新載入會重置測試資料。
- 核對 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 候選仍為 `4be2445dc5e6d73f677b9ed39da9aa8683b3a076`、[CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005) 成功。本次只驗證 iPhone Safari 的操作，未驗證正式共用登入或執行正式寫入；發布仍維持 HOLD。

## 2026-12-06（台灣時間）｜iPhone Safari 私人隔離驗收環境就緒

- 重查 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 仍為 `4be2445dc5e6d73f677b9ed39da9aa8683b3a076`，[CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005) 成功，無新候選提交。
- 私人測試環境使用該提交的前端、合成帳號與瀏覽器記憶體內的模擬 API，不含正式連線設定；阻擋外部 API 連線，重新載入即重置。桌面隔離預覽驗證登入、歷史、現金結清及取消；模擬 API 也通過今日新增、匿名歷史拒絕和無外部轉送。私人測試網址不列於此。
- **待 iPhone Safari 實機回報**：今日新增、解鎖歷史、現金結清與取消。這不驗證正式共用登入或正式帳務；未寫入正式環境、未跑 migration 或合併，發布維持 HOLD。

## 2026-12-06（台灣時間）｜V4.0.4 上線關卡及切換順序複核

- 重查 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13)，候選仍為 `4be2445dc5e6d73f677b9ed39da9aa8683b3a076`，[CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005) 成功。沒有新候選提交。
- 正式唯讀預檢已完成。正式共用登入的相容性未驗證，沒有因完成預檢或現行登入操作而視為通過；不要求使用者解除瀏覽器防護。iPhone Safari 實機寫入驗收須用合成資料與已確認隔離的後端，不能沿用預設 Preview。歷史補償證據仍須私下核對。
- 維持 **HOLD**。前置關卡完成後，另行審批正式 migration、共用帳號綁定與個別補償。正式切換需協調 migration、完成綁定、核對與前端版本：未綁定時受限操作會拒絕，舊前端不相容於新的現金結清介面。本輪不寫入正式環境、不部署、不合併。

## 2026-12-06（台灣時間）｜V4.0.4 正式 Dining 唯讀預檢完成

- 核對 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) HEAD `4be2445dc5e6d73f677b9ed39da9aa8683b3a076` 未變，同提交的 [CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005) 成功。
- 已獲核准查核正式 Dining 的表結構、權限及帳務完整性彙總。未擷取個別帳號、交易或餘額。詳細稽核留在私人交接，不寫入公開 repo。
- **發布仍為 HOLD。** 正式共用登入相容性與隔離環境的 iPhone Safari 實機驗收仍未確認。未執行 migration、正式身分綁定、補償、帳務寫入、部署或合併；未查 Research。

## 2026-12-06（台灣時間）｜共用登入候選更新 Draft #13，CI 通過

- 已依使用者授權將共用登入、台灣日界線及回歸測試提交至既有 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13)。獨立核對遠端 HEAD `4be2445dc5e6d73f677b9ed39da9aa8683b3a076` 和同 SHA 的 [CI #22](https://github.com/aricktai/dining-fee-sharing/actions/runs/47658521005)：Node 73/73、Mutation 8/8、Playwright 90 項符合預期（含 2 項負向網路隔離驗證）、Docker PostgreSQL 17.11 145/145。
- [同 SHA 的自動 Vercel Preview](https://vercel.com/at-w-personal/dining-fee-sharing/BV3Bk43q29WMXsHvJfSX4J69B8yU) 已 READY，只核對部署中繼資料。未合併、未執行正式 migration、補償或存取共用後端及 Research。正式 Auth、共用身分綁定、正式唯讀預檢與實機 Safari 仍是不同驗收關卡。

## 2026-12-06（台灣時間）｜隔離補測修正已整合回本機

- Local Codex 已整合日期邊界與回歸測試修正，仍未提交。獨立校驗候選 migration 與隔離雲端通過 145/145 的版本一致；本機測試調整另經審閱，但須以此版本的新 CI 驗證，不能沿用雲端副本或舊 CI 結果。
- 本機 Node 73/73、Mutation 8/8、語法與 diff 檢查通過；缺 Docker，未重跑 PostgreSQL。核對 [Draft #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 遠端仍為 `0a9831ce462cd4b03c80b0cef75bbd2d59335f84`，其 [CI #16](https://github.com/aricktai/dining-fee-sharing/actions/runs/47635939417) 不含本機修正。待使用者核可提交到既有 Draft 分支並核對新 CI；未變更正式環境。

## 2026-12-06（台灣時間）｜共用登入隔離補測

- 逐檔校驗本機候選的必要差異後，以 PostgreSQL 17.11 私有 loopback、合成資料補測。原差異 142/144 通過（8 項新授權案例皆過）；釐清兩個舊測試預期，另補臺灣日期邊界。雲端暫存修正版本 145/145 通過；需回到原本機分支整合，不能視為已提交。此次未使用 Docker，亦非正式 Auth／JWT 驗證。
- Playwright Chromium、WebKit 合計 90 項符合預期，含 2 項網路隔離反向驗證；皆為模擬後端，非 iPhone Safari 實機。Node 73/73、Mutation 8/8 通過。隔離暫存已移除。
- [Draft #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 仍為 `0a9831ce462cd4b03c80b0cef75bbd2d59335f84`，[CI #16](https://github.com/aricktai/dining-fee-sharing/actions/runs/47635939417) 不涵蓋未提交修正。未操作正式環境、未推送候選。發布關卡維持 HOLD。

## 2026-12-06（台灣時間）｜共用登入候選修正（本機，未推送）

- 按使用者決策保留單一共用登入。Local Codex 已完成伺服器端成員授權的候選修正，尚留在本機。核對 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 遠端仍為 `0a9831ce462cd4b03c80b0cef75bbd2d59335f84`；[CI #16](https://github.com/aricktai/dining-fee-sharing/actions/runs/47635939417) 僅覆蓋該遠端提交，未覆蓋本機修改。
- Codex 回報本機 Node 73/73、Mutation 8/8、語法及 diff 檢查通過；新增身分驗證案例尚未在隔離 PostgreSQL 跑過，Playwright 亦未實跑。本機缺少所需的測試環境；下一步先補隔離驗證。未提交本機修正、未更新候選 PR、未存取或變更正式環境。

## 2026-12-06（台灣時間）｜V4.0.4 授權關卡查核

- 重新核對 [Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 的候選 HEAD `0a9831ce462cd4b03c80b0cef75bbd2d59335f84` 與同提交的 [Regression CI #16](https://github.com/aricktai/dining-fee-sharing/actions/runs/47635939417) 為成功。
- 已完成正式 Dining 資料庫權限規則的唯讀審查。**發布關卡仍為 HOLD**：須完成群組身分設計及隔離驗收後，才考慮正式 Preflight 與 migration。此次未做正式登入驗收、未查帳號或交易資料、未寫入正式環境、未碰 Research。詳細稽核結果不記錄於公開 repo。

## 2026-12-06（台灣時間）｜文件 #14 合併後，Draft #13 同步主線

- 使用者已將 [純文件 PR #14](https://github.com/aricktai/dining-fee-sharing/pull/14) 合併至 `main`（`ed996d94490b3b4f2fb3d8aa1adaa1c2673f4028`）。[Draft PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 已納入該主線提交，最新候選 HEAD 為 `0a9831ce462cd4b03c80b0cef75bbd2d59335f84`。相對同步前 HEAD，差異只有 Markdown。
- [新 HEAD 的 Dining Regression CI #16](https://github.com/aricktai/dining-fee-sharing/actions/runs/47635939417) 已成功；四個階段 Node.js、Mutation、Playwright 和 Docker PostgreSQL 都通過。[同 SHA 的 Vercel Preview](https://vercel.com/at-w-personal/dining-fee-sharing/CY6QCLm8qeXrWiQ3VgwL1tTarbW5) 為 READY，並非正式發布。
- [候選 rollout](https://github.com/aricktai/dining-fee-sharing/blob/0a9831ce462cd4b03c80b0cef75bbd2d59335f84/docs/V4.0.4_ROLLOUT.md) 已把正式 Auth/JWT 與群組授權移到任何正式 DDL 之前。**正式群組登入與非成員拒絕、正式唯讀預檢及隔離環境的 iPhone Safari 實機驗收仍待驗證。** 未變更正式站、資料庫或錢包；未執行 migration、補償或觸及 Research。#13 維持 Draft。
- 這筆任務紀錄只是在 GitHub 留下查核結果，沒有新增 #13 先行合併條件。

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
