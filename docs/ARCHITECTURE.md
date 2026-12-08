# Architecture

```text
Browser
├─ UI / State / Calculation
├─ localStorage
│   └─ Favorites
├─ Geolocation
├─ OpenStreetMap / Overpass
│   └─ restaurant discovery
├─ Google Maps
│   └─ destination link
└─ Supabase
    ├─ REST API
    ├─ dining_records
    ├─ wallets / wallet_transactions
    ├─ authenticated wallet RPC (atomic + idempotent)
    ├─ Auth
    └─ RLS
```

## Deployment

- [GitHub](https://github.com/aricktai/dining-fee-sharing) 是 source of truth，管理 Git 與 PR。根目錄 `index.html` 可直接作為靜態網站發布。
- [GitHub Pages](https://aricktai.github.io/dining-fee-sharing/) 從 `main` 的根目錄發布。
- Vercel Production 由 Git 整合從 `main` 自動部署。非 production branch 的 push 會建立 Vercel Preview，供 PR 人工驗收。
- 本機、GitHub Pages、Vercel Production 與 Preview 使用同一份前端 Supabase 設定。Preview 的部署隔離不等於資料庫隔離，見 [Preview 與測試資料規則](../AGENTS.md#142-preview-and-test-data)。

## State
主要 state：
- selected
- splitMode
- payMode
- owed
- paid
- history
- myLocation
- wallets

Authentication token：sessionStorage。
共用地點由 Dining Supabase 提供。既有個人地點留在 localStorage。

Wallet balances 與 append-only ledger 儲存在 Supabase；前端只讀 summary/history，所有 balance mutation 透過 database-side RPC 完成。餐費錢包結清與 reversal 會在同一 PostgreSQL transaction 內同步更新 dining record。

## 架構原則
目前維持 single-file HTML；除非使用者明確要求，不改成 framework 或多檔 frontend。

## V4.0.4 候選版本

V4.0.4 將四種結清操作集中到資料庫交易。現金不寫 wallet ledger。所有 transfer 寫入以鎖定後的資料為準，拒絕從舊 client 傳送全量快照。
