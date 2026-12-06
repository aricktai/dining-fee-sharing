# Codex Instructions

## Development environment

Windows Codex Local is the verified maintenance environment for this repository. Work from the repository root using relative paths. The [Git and PR workflow](../AGENTS.md#41-local-development-and-pull-requests) also applies on macOS or Codex Cloud.

- Start with the current version in [Current State](CURRENT_STATE.md) and the latest GitHub `main` commit. Follow the [required reading](../AGENTS.md#3-documentation-map) before editing.
- The runtime entry point is the root `index.html`. Keep the single-file architecture and preserve existing product and business rules.
- Use Git and GitHub CLI for repository work. Python can serve a loopback static preview with `python -m http.server 8000 --bind 127.0.0.1` from the repository root. Use a browser for smoke checks and Node.js to check the extracted inline script with `node --check`.
- Run `node --test` and `node tests/verify-mutations.cjs` for application changes. Follow the [Playwright setup](../e2e/README.md) and run `npm run test:e2e` for browser changes. Use `npm run test:all` to run all three checks, and the [Test Plan](TEST_PLAN.md) for manual and isolated database checks.
- Treat Vercel Preview as a separate deployment of the same frontend configuration. Follow the [shared Supabase scope](../AGENTS.md#141-shared-supabase-database) and [test data rules](../AGENTS.md#142-preview-and-test-data) for any database work.

- Database regression uses the [disposable PostgreSQL suite](../db-tests/README.md) via `npm run test:db`. GitHub Actions can run it when local Docker is unavailable.

## Version and handoff

For pull requests, verify the [Dining Regression CI](CI.md) `regression` check matches the latest PR commit. Report the run link and any failures or pending fork approval.

[AGENTS.md](../AGENTS.md#5-versioning-rule) defines when the website version changes. Use the [handoff format](CHATGPT_HANDOFF.md) to report validation, the PR, Preview status, and any user acceptance still needed.

## V4.0.4 候選版本

V4.0.4 修改結清或錢包時，一同檢查舊 client 寫入、ledger identity 與方案 A。正式預檢與套用 SQL 都需要另外授權。
