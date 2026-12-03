# Codex Instructions

## Development environment

Windows Codex Local is the verified maintenance environment for this repository. Work from the repository root using relative paths. The [Git and PR workflow](../AGENTS.md#41-local-development-and-pull-requests) also applies on macOS or Codex Cloud.

- Start with the current version in [Current State](CURRENT_STATE.md) and the latest GitHub `main` commit. Follow the [required reading](../AGENTS.md#3-documentation-map) before editing.
- The runtime entry point is the root `index.html`. Keep the single-file architecture and preserve existing product and business rules.
- Use Git and GitHub CLI for repository work. Python can serve a loopback static preview with `python -m http.server 8000 --bind 127.0.0.1` from the repository root. Use a browser for smoke checks and Node.js to check the extracted inline script with `node --check`.
- Run `node --test` from the repository root for application changes. Review the [offline suite](../tests/README.md) for known failures and use the [Test Plan](TEST_PLAN.md) for relevant manual and isolated database checks. The [release checklist](RELEASE_CHECKLIST.md) covers Vercel Preview, user acceptance, and both production sites.
- Treat Vercel Preview as a separate deployment of the same frontend configuration. Follow the [shared Supabase scope](../AGENTS.md#141-shared-supabase-database) and [test data rules](../AGENTS.md#142-preview-and-test-data) for any database work.

## Version and handoff

[AGENTS.md](../AGENTS.md#5-versioning-rule) defines when the website version changes. Use the [handoff format](CHATGPT_HANDOFF.md) to report validation, the PR, Preview status, and any user acceptance still needed.
