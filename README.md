# Dining Record — 專案文件

這是一套供 **ChatGPT + Codex + GitHub** 共用的 Dining Record 專案記憶文件。

## Baseline
- 主線發布版為 **V4.4**。見 [目前狀態](docs/CURRENT_STATE.md)及 [PR #21 的部署核對](https://github.com/aricktai/dining-fee-sharing/pull/21)。
- **V4.5** 為手機導覽與版面候選。
- Single-file HTML
- Primary device: iPhone 16 Pro / Safari
- Source of truth: [GitHub repository](https://github.com/aricktai/dining-fee-sharing)
- Hosting: [GitHub Pages](https://aricktai.github.io/dining-fee-sharing/) 從 `main` 根目錄發布。Vercel Production 從 `main` 自動部署，Vercel Preview 用於開發分支。
- Development: 已完成 Windows Codex Local 接手，依 [開發流程](AGENTS.md#41-local-development-and-pull-requests) 提交 PR，由使用者驗收與決定是否合併。
- Backend: Supabase
- Nearby restaurants: OpenStreetMap / Overpass
- Maps: Google Maps link
- Members: A / S / E / J / P

## Repository 主要檔案

```text
/
├── AGENTS.md
├── index.html
├── README.md
├── .gitignore
├── supabase/migrations/
├── docs/
│   ├── PROJECT_CONTEXT.md
│   ├── PRODUCT_SPEC.md
│   ├── ARCHITECTURE.md
│   ├── DATA_MODEL.md
│   ├── UI_SPEC.md
│   ├── BUSINESS_RULES.md
│   ├── API_INTEGRATION.md
│   ├── CURRENT_STATE.md
│   ├── CHANGELOG.md
│   ├── DECISIONS.md
│   ├── TEST_PLAN.md
│   ├── CODEX_INSTRUCTIONS.md
│   ├── CHATGPT_HANDOFF.md
│   └── RELEASE_CHECKLIST.md
└── .github/
    └── copilot-instructions.md
```

## 回歸測試與 CI

本機依 [Playwright 安裝說明](e2e/README.md) 準備環境後，執行 `npm run test:all`。GitHub 的 [Dining Regression CI](docs/CI.md) 在對 `main` 的 PR 和 `main` 更新時執行前端回歸與[隔離 PostgreSQL 整合測試](db-tests/README.md)。

## 文件角色
| 文件 | 主要用途 |
|---|---|
| AGENTS.md | AI 總規則、文件導航與讀檔策略 |
| PROJECT_CONTEXT.md | AI 長期專案背景、不可違反規則 |
| PRODUCT_SPEC.md | 產品需求與功能規格 |
| ARCHITECTURE.md | 系統架構與模組 |
| DATA_MODEL.md | Supabase schema / RLS |
| UI_SPEC.md | UI、iPhone Safari 規格 |
| BUSINESS_RULES.md | 分攤、付款、結算規則 |
| API_INTEGRATION.md | Supabase / OSM / Maps |
| CURRENT_STATE.md | 目前真正實作狀態 |
| CHANGELOG.md | 版本歷史 |
| DECISIONS.md | 重要設計決策 |
| TEST_PLAN.md | 測試與 regression |
| CODEX_INSTRUCTIONS.md | Codex 工作規則 |
| CHATGPT_HANDOFF.md | ChatGPT ↔ Codex 交接格式 |
| RELEASE_CHECKLIST.md | 發版前檢查 |

## 開發文件的使用方式

實際讀檔策略以根目錄 `AGENTS.md` 為準：

- 每次 coding task 必讀：`PROJECT_CONTEXT.md`、`CURRENT_STATE.md`
- 其他文件依任務類型讀取
- 修改完成後，僅在內容確實受影響時更新對應文件

版本依 [AGENTS.md 的版本規則](AGENTS.md#5-versioning-rule)，純文件維護沿用目前網站版本。測試現況與操作案例見 [Test Plan](docs/TEST_PLAN.md)。
