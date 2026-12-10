# Dot 任務紀錄（Dining Fee Sharing）

## V4.6 常用地點排序與介面（候選）

### 管理頁單列展開

- 沿用 [Draft PR #23](https://github.com/aricktai/dining-fee-sharing/pull/23)，從 `a255f22818e1472fb62314fd1a552a1e80338b63` 接續。共用與本機地點預設收合，一次只展開一列。共用排序與改刪分組，選取依地點跟隨排序和改名，期間切換至其他列會保留新選取。刪除清除該列選取。migration、RPC 與權限沿用前次候選。
- 經 Chromium Mobile 與 WebKit Mobile 的 375、390、430 px 版面檢查，涵蓋長名稱、兩組觸點及鍵盤操作。定向案例 18/18，Node 95/95，Mutation 8/8。最新提交的完整四階段測試見 [PR #23 Checks](https://github.com/aricktai/dining-fee-sharing/pull/23/checks)。實機待依 [整合驗收清單](V4.3_IPHONE_SAFARI_ACCEPTANCE.md) 檢查。

- 基準為正式 V4.5 主線 `788f96e8d068e8b79aca60dc661db767e33aec50`。歷史圖示同尺寸、計算機成功帶入後關閉、快選增加間距，管理頁另有免登入新增欄。
- 共用順序由 Dining 成員調整。新增放末尾，改名保留位置，並行異動以私有 singleton 及版次防止覆寫。候選接舊 API 時，共用清單可讀與選取，共用寫入停用。舊 V4.5 前端沿用原查詢及 RPC。權限設計依 [Supabase 資料庫函式](https://supabase.com/docs/guides/database/functions) 與 [Data API 權限指南](https://supabase.com/docs/guides/api/securing-your-api)。
- 正式版本仍為 V4.5。正式 migration、合併與發布分別待核准。iPhone Safari 實機尚待依 [整合驗收清單](V4.3_IPHONE_SAFARI_ACCEPTANCE.md) 執行。
- 本機 Node 95/95、Mutation 8/8、Playwright 128 一般通過及 2 預期網路攔截、隔離 loopback PostgreSQL 17.12 為 166/166。Chromium Mobile 及 WebKit Mobile 以 375、390、430 px 驗證版面及操作。並行排序只接受其中一筆，舊版查詢與遷移前的名稱順序均在合成資料驗證。遠端結果見候選 PR 的 Checks。

## V4.5 手機導覽與紀錄版面

### 發布核對

- 介面提交 `2c1180b4aea36a811bdc83f193d085325e822288` 的 [CI #79](https://github.com/aricktai/dining-fee-sharing/actions/runs/48359386488) 四階段通過。發布文件收尾後，以 [PR #22](https://github.com/aricktai/dining-fee-sharing/pull/22) 記錄最終提交、合併後 CI 與兩個正式首頁的版本及內容核對。實機 iPhone Safari 尚待驗收。

### 服務連線圖示與常用地點管理頁

- 從 [Draft PR #22](https://github.com/aricktai/dining-fee-sharing/pull/22) 的 `2f33584387d824a2e0b308b37e7b160d6b8016d9` 接續。今日標題左側改用 Wi‑Fi 指示服務連線，分辨同步中、成功、服務回應錯誤及無法連線。常用地點快速清單改成雙欄，新增同列，另設管理頁保留既有登入與改名、刪除確認。返回保留今日草稿。
- 本機定向驗證 14/14 通過。Chromium Mobile 與 WebKit Mobile 在 375、390、430 px 覆蓋雙欄、長名稱、免登入新增、管理頁與返回草稿。完整 Node 95/95、Mutation 8/8、Playwright 124 一般通過及 2 預期網路攔截，無非預期失敗或跳過。遠端四階段驗證見 [PR Checks](https://github.com/aricktai/dining-fee-sharing/pull/22/checks)，實機 iPhone Safari 仍待依 [整合驗收清單](V4.3_IPHONE_SAFARI_ACCEPTANCE.md) 執行。

### 預覽後微調｜同步標題及歷史刪除對齊

- 從 [Draft PR #22](https://github.com/aricktai/dining-fee-sharing/pull/22) 的 `2f1507f828b855045bf592491c35979b653b5627` 接續。移除今日同步標題左側的藍色內陰影，保留尺寸、同步提示與各頁主導覽選取樣式。歷史編輯留在右上，刪除與總餐費同列置中。長餐廳名稱換行時，刪除會跟著總餐費列移動。
- Chromium Mobile 與 WebKit Mobile 的 375、390、430 px 案例確認新增的尺寸、對齊、間距和觸點斷言，以及上一輪的常用地點與計算機位置。本機 Node 95/95、Mutation 8/8、Playwright 118 一般通過及 2 預期網路攔截，無非預期失敗或跳過。實機另依 [整合驗收清單](V4.3_IPHONE_SAFARI_ACCEPTANCE.md) 檢查。最新提交的四階段驗證見 [PR #22 Checks](https://github.com/aricktai/dining-fee-sharing/pull/22/checks)。

### 2026-12-10（台灣時間）｜四項版面調整

- 沿用 [Draft PR #22](https://github.com/aricktai/dining-fee-sharing/pull/22)，起點為 `844d866f552f3a4a229392609bf6b82ce342b376`。今日標題比照主導覽尺寸，歷史卡片的兩個操作移到頂部右側堆疊，常用地點移至餐廳輸入右側，計算機移至五人選擇列的最右側。
- Chromium Mobile 與 WebKit Mobile 的 375、390、430 px 定向驗證 12/12 通過。完整本機回歸為 Node 95/95、Mutation 8/8、Playwright 118 一般通過及 2 預期網路攔截，無非預期失敗或跳過。手機實機依 [整合驗收清單](V4.3_IPHONE_SAFARI_ACCEPTANCE.md) 另驗，這次提交的自動檢查見 [PR #22 Checks](https://github.com/aricktai/dining-fee-sharing/pull/22/checks)。

### 初版候選

- 從 V4.4 主線 `0666e9c4540d4bcedb3f4d98269c0c9676c87c55` 開發。三頁共用錢包與歷史主列，首頁以「今日用餐」標題顯示同步狀態，定位和附近餐廳操作移至標題旁。歷史卡片保留原有編輯與刪除條件，將兩個操作分置右上與右下。見 [介面規格](UI_SPEC.md) 和 [測試計畫](TEST_PLAN.md)。
- 本機以合成資料驗證 Node 95/95、Mutation 8/8 與隔離 PostgreSQL 17.12 的 163/163。Playwright 共 120 項，118 一般通過、2 預期網路攔截、0 非預期失敗、0 跳過。Chromium Mobile 和 WebKit Mobile 均驗證 375、390、430 px。實機 iPhone Safari 尚待依 [整合驗收清單](V4.3_IPHONE_SAFARI_ACCEPTANCE.md) 執行。GitHub 檢查以此候選 Draft PR 的 HEAD 為準。[Dining Regression CI](https://github.com/aricktai/dining-fee-sharing/actions/workflows/regression.yml)
- 本輪讀取兩個正式首頁的 HTML，均回傳 HTTP 200，顯示 V4.4，Git blob `6a2b240d3d733cb6ab4c7ae3964e73ccc2da9330` 與主線相同。V4.5 的差異限單檔介面、合成瀏覽器測試和文件。

## V4.4 餐費小計算機

- 從 V4.3 主線 `37a80fa0b48558da7177e0532842ac52be50112a` 開發。首頁餐費區的底部計算機可連算、修正與清除。結果以整數分處理，明確帶入才修改指定欄位並觸發既有表單更新。見 [需求](PRODUCT_SPEC.md#v44-餐費小計算機) 與 [驗證項目](TEST_PLAN.md#v44-餐費小計算機)。
- Node 95/95、Mutation 8/8 已驗證。375、390、430px 的 Chromium Mobile 與 WebKit Mobile 中，6/6 定向案例確認各欄帶入、既有分攤預覽、關閉、非法結果與精確零，並確認未自動送出。實機 iPhone Safari 尚待驗收。此次只修改前端、合成測試與文件。
- 完整本機回歸為 Playwright 114 一般通過、2 項預期網路攔截、0 非預期失敗及 0 跳過，隔離 PostgreSQL 17.12 為 163/163。[CI #72](https://github.com/aricktai/dining-fee-sharing/actions/runs/48209918446) 已驗證功能提交 `ad462ca588a161bb755e79f34a18284cbaf9d6fc`。最終提交的 CI、合併與正式部署核對見 [PR #21](https://github.com/aricktai/dining-fee-sharing/pull/21)。

## V4.3 正式發布與文件交接

- 2026-12-09（台灣時間），[PR #18](https://github.com/aricktai/dining-fee-sharing/pull/18) 已合併至 `439a9febff24fa6ef0e44d53e5a45fc9fd63c4d3`。[合併前 CI #67](https://github.com/aricktai/dining-fee-sharing/actions/runs/48109120789) 對應候選 `7f01f48c0839f2b37b343d575915f580529b6cc3`，[合併後 CI #68](https://github.com/aricktai/dining-fee-sharing/actions/runs/48110732796) 對應正式合併提交。Node.js、Mutation、Playwright 和隔離 PostgreSQL 四階段皆通過。
- 本輪以 HEAD 與 GET 重新查核兩站首頁，均回傳 HTTP 200 並顯示 V4.3，HTML 的 Git blob `d75e3387025d12af53e04a2d13a3778ad554018f` 與合併提交的 `index.html` 一致。 [Vercel 正式站](https://dining-fee-sharing.vercel.app/) · [GitHub Pages](https://aricktai.github.io/dining-fee-sharing/)
- 發布交接已確認 V4.2 migration 與 V4.3 的 `20261209000000_v43_history_edit.sql` 均已套用。V4.3 正式前檢 10/10、後檢 21/21，Data API `limit=0` 的 HEAD 回傳 HTTP 200，使用者曾從 V4.2 正式頁解鎖並讀取歷史。本輪只取得網站 HTML。V4.3 的 [iPhone Safari 整合驗收](V4.3_IPHONE_SAFARI_ACCEPTANCE.md) 尚待執行，操作順序及回退見 [發布手冊](V4.3_ROLLOUT.md)。

### 既有文件 Draft 盤點

| Draft | 核對的 HEAD／當時 base | 保留與後續 |
| --- | --- | --- |
| [#15](https://github.com/aricktai/dining-fee-sharing/pull/15) | `3c2830db5ea94d9f6397f737ea3909185f66da40`／`ed996d94490b3b4f2fb3d8aa1adaa1c2673f4028` | 保留先查候選 PR、以同 HEAD 核對 CI、堆疊 PR 隨實際主線重新檢查的規則。保留 V4.0.4 發布及 V4.1 生效規格的歷史索引。原候選時序與早期進位方案已由發布事實及正式分攤規則取代。 |
| [#19](https://github.com/aricktai/dining-fee-sharing/pull/19) | `63363eb6c1b377b089b2577545f4e53b47288b48`／`4fcf0aaecb53fb0b872d0de673f296a7652b7217` | 持續執行、追蹤 CI 和暫停／恢復規則已整理進 [Continuous Execution Mode](CHATGPT_HANDOFF.md#continuous-execution-mode)。當時的 V4.2／V4.3 整合風險已在 #18 同步、實際 CI 和正式發布中處理。 |

兩個 Draft 均維持開啟供保留原始證據。本次文件經審查合併後，owner 可考慮關閉舊 Draft，因為仍有效的規則及發布索引已有現行入口。舊 PR 繼續保存歷史差異。

### V4.0.4 與 V4.1 的歷史索引

- V4.0.4 的 [PR #13](https://github.com/aricktai/dining-fee-sharing/pull/13) 已發布，主線提交為 `af92d4df0ea562b5b8f3b20e97e604af688d5f88`，[合併前 CI #53](https://github.com/aricktai/dining-fee-sharing/actions/runs/47873794457) 與 [合併後 CI #54](https://github.com/aricktai/dining-fee-sharing/actions/runs/47874712018) 通過。當時的正式 Auth 相容性及合成 iPhone Safari 驗收各有自己的範圍，保留於 [#15 的歷史發布資料](https://github.com/aricktai/dining-fee-sharing/blob/3c2830db5ea94d9f6397f737ea3909185f66da40/docs/V4.0.4_RELEASE_READINESS.md)。
- V4.1 的 [PR #16](https://github.com/aricktai/dining-fee-sharing/pull/16) 已發布。現行分攤採基本份額向下取整，精確尾差由 A 承擔。以 [目前功能](CURRENT_STATE.md#v41-已發布功能) 和 [分攤規則](BUSINESS_RULES.md) 為準。

## V4.3 歷史分頁與編輯

- 發布前，[PR #18](https://github.com/aricktai/dining-fee-sharing/pull/18) 同步 V4.2 main `f1d1f725e27880f99fb404b2ca76f8d49b864c82`，沿用十個已驗證的衝突解法，兩份 migration 保留原始內容。正式結果見上方發布紀錄。
- 歷史 API 仍由原有授權保護。以 ID 游標讀到空頁，不能把 API 上限當成全部。畫面以台北月份判定是否折疊已結清紀錄。上月仍有未結清、部分結清或不明時完整顯示；更早的這三種狀態也直接顯示。已結清或無需結清的較早紀錄維持日期、時間、ID 順序，逐次展開五筆。明確搜尋可比對全部歷史。
- Dining 成員可改餐廳名稱及私有備註。現金取消在既有資料不一定留下證據，所以 migration 前的紀錄只開文字編輯。migration 後由資料庫追蹤可證明從未結清的紀錄，首次結清或任何既往證據均永久封閉財務編輯。財務變更由伺服器以 V4.1 整數分、A 承擔尾差及個別小菜規則重算，前端顯示方向和金額並回送確認結果。
- 編輯與結清鎖住同一筆餐費資料，刪除沿用既有列鎖與保護。財務修改增加結清修訂號；舊用戶端的固定修訂號與過時頁面不能結清改過的條件。沒有當前修訂前的新函式呼叫不能直接改帳，備註由獨立 RLS 保護。發布前請核對有效權限、RPC schema cache、iPhone Safari、跨版本結清與合成並行。未改錢包商業邏輯、Research 或部署設定。
- 遷移後 V4.2 可繼續結清修訂號為 0 的紀錄。若日後回退 V4.2 前端，保留伺服器端修訂防護，並依 [V4.3 發布順序與回退](V4.3_ROLLOUT.md) 恢復已重算紀錄的結清能力。
- 同步至實際 V4.2 主線後，Windows 本機 Node 92/92、Mutation 8/8、Chromium 與 WebKit 的 Playwright 110 項符合預期（含 2 項隔離負向驗證）、loopback PostgreSQL 17.12 為 163/163。共用登入可從地點管理延續至歷史，歷史改名不影響共用地點。獨立的 metadata SQL 合成驗證在遷移前通過 10 項、遷移後通過 21 項，也偵測到權限偏差。正式資料、正式 Data API 與 iPhone Safari 實機未納入此輪測試。

## V4.2 共用常用地點

- V4.2 從已發布 V4.1 的 main `4fcf0aaecb53fb0b872d0de673f296a7652b7217` 開發。沿用常用地點清單。未登入可讀取、選取、手打新增或按 OSM 星號加入；改名與刪除使用原歷史登入，伺服器以 Dining 共用帳號綁定驗證。
- [PR #17](https://github.com/aricktai/dining-fee-sharing/pull/17) 已在台灣時間 2026-12-08 合併，正式 main 為 `f1d1f725e27880f99fb404b2ca76f8d49b864c82`。[合併前 CI #64 第二次執行](https://github.com/aricktai/dining-fee-sharing/actions/runs/48087040028/attempts/2) 和 [合併後主線 CI #65](https://github.com/aricktai/dining-fee-sharing/actions/runs/48095656976) 均通過。Vercel 正式 alias 由發布交接核對對應此 SHA，GitHub 的 [Vercel 部署狀態](https://vercel.com/at-w-personal/dining-fee-sharing/8y5JkZMrFWSs2WyhjrpLPmZUoZLb) 為成功。GitHub Pages 待另行核對。
- 共用資料只有名稱，無地址、座標、來源帳號或 IP。去除前後空白並合併連續空白後限 1 至 80 字，以不分大小寫唯一索引去重。全站共用新增每個一分鐘時段最多 10 個，清單最多 250 個。重複新增不計額；達上限仍能讀取與記餐。既有個人地點保留在裝置，只有逐筆明確加入才送名稱。
- 公開讀走欄位 grants 與 RLS。公開新增走單一受限 RPC，由一筆私有計數器序列化，免記錄來源個資。改名與刪除走受限 RPC，判定 Dining 成員。手打餐廳、歷史名稱、分攤與錢包維持原行為。
- 交接檢查以同 SHA 的 Draft PR 與 CI 為準，包含合成 PostgreSQL、Node 與離線瀏覽器。正式發布前先確認既有 Dining 成員函式、實際 ACL 及 API 路由，安排另行核准的 Dining-only migration，再用隔離資料驗收兩種身分與降級行為。Vercel Preview 共用正式後端，功能驗收留在合成環境。
- 本機 Node 回歸 89/89、前端 Mutation 8/8、Edge 桌面與手機尺寸的地點流程 18/18 通過。Windows 免安裝 PostgreSQL 17.12 的拋棄式 loopback 實例跑完整 DB suite 154/154 通過。真正的 iPhone Safari 及正式 PostgREST 尚未驗證。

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
