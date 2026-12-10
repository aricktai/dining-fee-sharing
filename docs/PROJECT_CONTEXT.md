# Project Context

## 專案
Dining Record：固定五人群組的外出用餐紀錄與餐費結算 Web App。

## Current Baseline
**V4.6**（候選）。正式版本為 V4.5，部署核對見 [PR #22](https://github.com/aricktai/dining-fee-sharing/pull/22)。

版本規則見 [AGENTS.md](../AGENTS.md#5-versioning-rule)。

## 技術
- 根目錄 `index.html` 內含 HTML、CSS、JavaScript。
- GitHub 為 Git 與 PR 的來源。GitHub Pages 從 `main` 根目錄發布，Vercel 從 `main` 自動部署 Production，非 production branch 建立 Preview。見 [Architecture](ARCHITECTURE.md#deployment)。
- Supabase 提供 Database、Authentication 及 RPC。共用資料庫範圍見 [AGENTS.md](../AGENTS.md#141-shared-supabase-database)。
- Windows Codex Local 是已驗證的維護環境。使用 [開發流程](../AGENTS.md#41-local-development-and-pull-requests) 與 repository-relative paths。
- OpenStreetMap / Overpass
- Google Maps link
- localStorage（常用地點）

## 固定成員
A / S / E / J / P；每次 1～5 人。

## 不可違反規則
1. 個別金額模式不得預填平均值。
2. 個別金額輸入必須即時顯示與總餐費的差額。
3. 多人付款輸入必須即時顯示與總餐費的差額。
4. 不得因每次輸入而重新建立 input，避免 iPhone Safari 鍵盤消失。
5. 常用地點可新增、查看、選取、刪除，並以 localStorage 保存。
6. OSM 搜尋不能因特殊餐廳名稱或異常資料造成整個 App 失效。
7. 今日資料可直接查看；完整歷史需要登入。
8. 歷史紀錄可搜尋與單筆刪除。
9. 前端不得放 service_role / secret key。
10. 依變更範圍執行 [測試與文件驗證](../AGENTS.md#15-testing)。
11. 小菜金額包含在總餐費內；個別模式以「個人主餐 + 小菜分攤」計算應付。
12. 結清狀態以每筆 transfer 為準，整筆狀態只能由 transfers 推導；舊 transfer 缺少欄位時為 unknown。

## AI 規則
若文件與使用者最新明確需求衝突，不要自行猜測；先指出衝突。

## V4.0 Wallet Baseline
A/S/E/J/P 各有獨立 Supabase wallet。餘額可為負數；所有變動保留 immutable transaction，餐費 wallet 結清與撤銷由 database RPC 原子處理。
