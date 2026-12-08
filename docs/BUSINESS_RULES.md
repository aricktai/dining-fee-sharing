# Business Rules

BR-001：每次用餐 1～5 人。
BR-002：成員固定 A/S/E/J/P。
BR-003：V4.1 新建平均分攤時，以整數分計算。每位用餐者的基本應付為 floor（總餐費分數 ÷（100 × 用餐人數））元。原餐費扣除基本份額總和後，剩餘金額（含分角）全部加到 A 的應付，即使 A 未用餐或未代墊。A 不用餐且尾差大於零時，儲存 `owed.A`，參與者名單維持原值。單一與多人付款共用此規則。原餐費、實際代墊及代墊合計維持原值。結算以實付減應付計淨額，不自轉。舊紀錄沿用儲存值，個別分攤不適用此規則。
BR-004：個別分攤不預填平均值。
BR-005：個別應付 = 個人主餐 + 小菜分攤；個別應付差額 = 總餐費 - 應付合計。
BR-006：多人付款差額 = 總餐費 - 已輸入付款合計。
BR-007：不足顯示「尚差」，超出顯示「超出」，相等顯示「已相符」。
BR-008：儲存時個別應付合計必須等於總餐費。
BR-009：儲存時多人付款合計必須等於總餐費。
BR-010：single payer 支付全部總餐費。
BR-011：balance = paid - owed，再產生 from → to。
BR-012：favorites 使用 localStorage。
BR-013：history 需要 authenticated session。
BR-014：明顯新功能依功能版本推進；小功能調整、UI 微調、Bug fix 或行為修正依 patch version 順序遞增。
BR-015：小菜總額已包含於總餐費，平均分攤不得再次加上小菜。平均及個別分攤都須符合 0 ≤ 小菜金額 ≤ 總餐費。
BR-016：小菜以「分」為單位平均分配；除不盡的餘分依固定成員順序分配，使小菜分攤合計精確等於小菜總額。
BR-017：沒有參與者時不計算小菜除法；小菜空白或 0 時視為 0。
BR-018：每筆新 transfer 必須含 `settled: false` 與 `settled_at: null`；標記結清時保存 ISO datetime，取消時清空時間。
BR-019：整筆結清狀態集中由 transfers 推導：無 transfer 為 `not_required`；任一 transfer 缺少 Boolean `settled` 為 `unknown`；全 false 為 `unsettled`；真假並存為 `partial`；全 true 為 `settled`。
BR-020：舊紀錄第一次操作結清狀態時，所有舊 transfers 一併加入結清欄位，未被選取者預設未結清。
BR-021：每筆 transfer 必須個別選擇現金或付款者錢包結清，不提供批次全部現金結清。
BR-022：participants 只代表需要分攤餐費的人；付款人可為固定 A/S/E/J/P 中任一人，不要求存在於 participants。
BR-023：單一付款人預設為 S，仍可改選其他固定成員；多人付款也必須提供固定五人，並以五人的付款合計驗證總餐費。
BR-024：非 participant 的 owed 為 0，其 paid 必須納入 balance 與 transfers 計算。

BR-025：A/S/E/J/P 各有獨立 wallet，付款者只能使用自己的 wallet；receiver wallet 不增加且不支援代付。
BR-026：wallet balance 可小於 0，不得以餘額不足拒絕 settlement，亦不得建立 `balance >= 0` constraint。
BR-027：wallet transaction 類型為 topup（正）、settlement（負）、adjustment（正負）及 reversal（與原 settlement 相反）；不得刪除交易以撤銷。
BR-028：wallet settlement/reversal 必須在 database transaction 同步更新 balance、transaction、transfer 與 settlement_status，並以唯一 reference 防止重複扣款或加回。
BR-029：新 transfer 含 `settlement_method:null`；現金為 `cash`、錢包為 `wallet`。舊 settled 且 method 缺失者顯示未記錄。
BR-030：儲值與人工調整皆使用 server-side idempotency key；adjustment 必須填 note。金額以最多兩位小數的 numeric 與前端 cents 運算。

BR-031：儲存用餐紀錄前，總餐費、小菜金額、個別分攤的主餐金額與多人付款的各筆金額必須是有限且非負的數值。多人付款須檢查固定 A/S/E/J/P 全員，包含未用餐的付款人。驗證失敗時顯示原因、保留表單並阻止送出。

## V4.0.4 候選版本

BR-030：所有結清變更透過資料庫原子操作，以鎖定後的 transfers 為準。BR-031：待退款扣款或來源無法確認時禁止刪除，刪除不得自動退款。BR-032：reference 重試必須比對操作識別，包含調整的去空白原因；錢包撤銷核對原扣款來源與 generation。

### 正式預檢後的 V4.0.4 補修

BR-033：人工補償只記錄管理員確認的歷史孤立扣款與既有 adjustment。須核對原紀錄已不存在、可驗證的 reference、同一錢包、等額反向金額及尚未 reversal。新增關聯不產生扣款、退款或帳本變更。
