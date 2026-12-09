# AI Coding Instructions

## 1. Project Scope

This repository contains the **Dining Record** web application.

### Current implementation
- Primary implementation file: `index.html`
- Architecture: single-file HTML application
- Target device: iPhone, especially iPhone Safari
- GitHub: source of truth for Git, branches, and pull requests
- Hosting: GitHub Pages from the root of `main`, Vercel Production from `main`, and Vercel Preview from development branches
- Backend: Supabase
- Nearby restaurant search: OpenStreetMap / Overpass API
- Map navigation: Google Maps links
- Fixed participants: A / S / E / J / P

Do not split `index.html` into `app.js`, `style.css`, or other source files unless explicitly requested by the user.

## 2. Source-of-Truth Priority

When determining current behavior or requirements, use this priority:

1. The user's latest explicit instruction
2. `AGENTS.md`
3. `docs/PROJECT_CONTEXT.md`
4. `docs/CURRENT_STATE.md`
5. Relevant detailed specification documents under `docs/`
6. Current implementation in `index.html`
7. Historical/original documents only when explicitly requested

Do not use archived or old versions to infer current behavior unless the user explicitly asks for historical comparison or recovery.

## 3. Documentation Map

### 3.1 Read for every coding task

Before modifying code, always read:
- `docs/PROJECT_CONTEXT.md`
- `docs/CURRENT_STATE.md`

### 3.2 Read according to the task

Read these when the task touches the corresponding area:
- `docs/PRODUCT_SPEC.md` — product requirements and user-facing behavior
- `docs/BUSINESS_RULES.md` — split, payment, settlement, validation, calculations
- `docs/UI_SPEC.md` — UI/UX, iPhone Safari, input behavior
- `docs/ARCHITECTURE.md` — application structure, state, storage, integrations
- `docs/DATA_MODEL.md` — Supabase schema, JSON structures, RLS intent
- `docs/API_INTEGRATION.md` — Supabase, OSM/Overpass, Google Maps, geolocation
- `docs/DECISIONS.md` — established design decisions that should not be casually reversed

When a proposed change conflicts with an existing decision, do not silently override it.

### 3.3 Workflow documents

Use at the appropriate stage:
- `docs/TEST_PLAN.md` — regression and acceptance checks
- `docs/CHANGELOG.md` — meaningful released/versioned changes
- `docs/RELEASE_CHECKLIST.md` — release/deployment preparation

### 3.4 Special-purpose documents

- `docs/CODEX_INSTRUCTIONS.md` — Codex-specific working rules
- `docs/CHATGPT_HANDOFF.md` — ChatGPT ↔ Codex handoff format

These complement `AGENTS.md`; they do not replace it.

## 4. Required Coding Workflow

### 4.1 Local development and pull requests

Windows Codex Local is the established maintenance environment. Use repository-relative paths so the same workflow works on other Windows machines, macOS, and Codex Cloud.

1. Verify the repository root, remote, and working tree. Sync with the latest GitHub `main`.
2. Create a `codex/<topic>` development branch from the verified `main` commit. If the existing remote `codex` branch prevents that prefix, use `codex-<topic>` and preserve the existing branch. Read the documents required below before implementing the change.
3. Make the scoped change, run appropriate local and regression checks, and update the affected documentation.
4. Commit, push the development branch, and open a pull request against `main`.
5. Confirm the Vercel Preview for the PR's commit and hand it to the user for any required acceptance testing. The user decides whether to merge the PR. Do not commit or push directly to `main`, or merge on the user's behalf.

See [Codex Local instructions](docs/CODEX_INSTRUCTIONS.md), [Continuous Execution Mode](docs/CHATGPT_HANDOFF.md#continuous-execution-mode), and the [release checklist](docs/RELEASE_CHECKLIST.md).

### 4.2 Application changes

When modifying `index.html`:

1. Read `docs/PROJECT_CONTEXT.md`.
2. Read `docs/CURRENT_STATE.md`.
3. Identify the functional areas affected.
4. Read only the relevant specification documents.
5. Check `docs/DECISIONS.md` when an existing design decision may be affected.
6. Inspect the relevant portion of `index.html`.
7. Make the smallest change that satisfies the request.
8. Preserve unrelated existing functionality.
9. Run the relevant checks from `docs/TEST_PLAN.md`.
10. Update documentation when a confirmed change makes persistent project knowledge inaccurate.
11. Update `docs/CHANGELOG.md` for meaningful released/version changes.
12. Update `docs/CURRENT_STATE.md` when the implemented state materially changes.

## 5. Versioning Rule

- Main release version: **V4.4**. See [PR #21](https://github.com/aricktai/dining-fee-sharing/pull/21) for deployment verification.
- Feature candidate in this branch: **V4.5**.
- Feature versions may advance as **V4.0 → V4.1**.
- Small feature adjustments, UI refinements, bug fixes, and behavior fixes may use patch versions such as **V4.0.1 → V4.0.2**.
- Documentation-only maintenance keeps the current website version.
- Keep version references consistent across code and documentation.

## 6. Current Architecture

The current application is a single-file implementation:

```text
index.html
```

Do not assume `app.js` or `style.css` exists unless the user explicitly requests an architectural change and those files are created.

The root `index.html` is the authoritative current implementation.

## 7. Files AI Should Not Read Unless Explicitly Requested

Do not inspect these directories unless the user specifically asks:
- `backup/`
- `old/`
- `archive/`
- `test-data/`
- `screenshots/`

Do not modify archived versions unless explicitly requested.

## 8. Requirement Change Detection

When the user introduces a new requirement, constraint, preference, business rule, UI rule, architecture decision, integration requirement, or versioning rule that may affect future work:

1. Do not silently treat it as a permanent rule.
2. Identify it as a potential project change.
3. Ask whether it should be recorded when confirmation is needed.
4. If confirmed, update the appropriate documentation file.
5. Do not update documentation for temporary ideas or discussion.

## 9. Conflict Handling

If project documents conflict:

1. Do not silently choose one.
2. Identify the conflict.
3. Use the source-of-truth priority and documented current state where that clearly resolves it.
4. If the conflict remains unresolved, ask the user.
5. After confirmation, update the appropriate document so the conflict does not recur.

## 10. Preserve Existing Features

When implementing a new feature or fix:
- Do not remove existing functionality.
- Do not redesign unrelated UI.
- Do not change database field names unnecessarily.
- Do not change API behavior unnecessarily.
- Do not change established business rules unless explicitly requested.
- Do not replace OpenStreetMap with another provider unless explicitly requested.
- Do not introduce a framework or build system unless explicitly requested.

Prefer minimal, targeted modifications.

## 11. Security

Never expose or commit:
- Supabase service-role keys
- secret/private API keys
- passwords
- access tokens
- authentication secrets
- private credentials

The browser application may contain the intended Supabase publishable/public configuration where appropriate for the existing architecture.

Do not weaken authentication, authorization, or RLS assumptions merely to simplify implementation.

## 12. iPhone / Safari Compatibility

The application is primarily designed for iPhone Safari.

When modifying UI:
- preserve touch usability
- preserve responsive behavior
- preserve date/time input compatibility
- avoid rebuilding the active amount input while typing
- avoid desktop-only interaction patterns
- avoid unnecessary browser-dependent behavior

Treat reported iPhone Safari regressions as priority test cases.

## 13. External API Changes

When modifying Supabase, OpenStreetMap / Overpass, Google Maps, or browser geolocation behavior, read `docs/API_INTEGRATION.md` first.

Preserve existing error handling and fallback behavior unless explicitly requested otherwise.

## 14. Database Changes

Before changing Supabase-related data behavior:

1. Read `docs/DATA_MODEL.md`.
2. Check the current implementation in `index.html`.
3. Read `docs/API_INTEGRATION.md`.
4. Check `docs/DECISIONS.md` when relevant.

Do not rename or remove database fields without explicit confirmation.

### 14.1 Shared Supabase database

- Project: `dining-record` (`rgpowulqlelzxwomyxpf`).
- PostgreSQL: `17.11` (environment baseline supplied by the user on 2026-11-19).
- Dining uses the `public` schema. AI Research Hub is a separate project using `research` with production data and revision history.
- Dining may maintain only objects confirmed to belong to Dining in `public`. Examples include `public.dining_records`, `public.wallets`, `public.wallet_transactions`, and Dining-specific RPC functions, indexes, constraints, and RLS policies. Presence in `public` alone does not establish ownership.

#### Protected Research scope

Dining tasks must never:

- Modify, drop, recreate, or empty `research` or change any `research.*` object.
- Modify, delete, or reconfigure `research_*` database roles.
- Change Research RLS policies, functions, GRANT/REVOKE, or default privileges.
- Change Research production data or revision history.
- Change Data API exposed schemas, including adding `research`.
- Run Research Bootstrap, Gateway, or data repair.

#### Database-wide operations

Explicit confirmation is required before a database reset, full database rebuild, global cleanup, cross-schema destructive migration, global role cleanup, global REVOKE, or changes to default privileges, extensions, event triggers, or database-level configuration. If an operation could affect Research or another non-Dining object, stop and explain the specific impact and a Dining-only alternative. Confirmation does not authorize changes to the protected Research scope.

#### Migration rules

- Use schema-qualified object names and change only objects confirmed to belong to Dining.
- Routine Dining work does not require a new full-database backup or security audit. Reserve extra confirmation for high-risk operations with possible cross-project impact.
- Run a production migration only with explicit user authorization. Resolve Dining issues within Dining's scope.

### 14.2 Preview and test data

Vercel Preview isolates the deployment. It uses the same shared Supabase project as production.

- Use mocks, fixtures, or an isolated test environment for automated tests. Ordinary automation must not write to production Supabase.
- Obtain explicit user authorization and define the test data scope before any write-based acceptance test on production.
- Do not independently create, rebuild, or clear the shared Supabase project.

## 15. Testing

For meaningful code changes:
- use the relevant cases in `docs/TEST_PLAN.md`
- perform syntax/structural checks where possible
- run targeted tests for the changed behavior
- run regression tests for affected existing features

For UI changes, include iPhone-sized behavior. For calculations and data changes, include representative and boundary cases.

Run `node --test` and `node tests/verify-mutations.cjs` from the repository root for application changes. Run `npm run test:e2e` when browser behavior is affected, or `npm run test:all` for the complete check. See the [offline Node suite](tests/README.md) and [Playwright suite](e2e/README.md) for prerequisites, coverage, and known failures. Follow §14.2 for test data and use an isolated database for integration testing. For wallet SQL, data permissions or database consistency changes, run the [isolated PostgreSQL suite](db-tests/README.md). Confirm the [Dining Regression CI](docs/CI.md) `regression` check for the latest PR commit. For documentation-only changes, verify references, consistency, and the changed-file scope.

## 16. Documentation Maintenance

Documentation is part of the project.

Update the appropriate document when a confirmed change affects:
- requirements
- business rules
- architecture
- data model
- UI specifications
- API integration
- project decisions
- current implementation state
- released functionality

Avoid duplicating the same rule across many files when one authoritative document is sufficient.

## 17. Changelog

When releasing a new version:

1. Confirm the version sequence.
2. Update `docs/CHANGELOG.md`.
3. Summarize meaningful implemented changes.
4. Keep version history chronological.

Do not log temporary ideas as released changes.

## 18. Recommended Task Reading Matrix

| Task | Documents to Read |
|---|---|
| Any code change | PROJECT_CONTEXT + CURRENT_STATE |
| New feature | PRODUCT_SPEC + relevant BUSINESS_RULES/UI_SPEC |
| Business calculation | BUSINESS_RULES + DATA_MODEL when persistence is affected |
| UI modification | UI_SPEC |
| Architecture change | ARCHITECTURE + DECISIONS |
| Supabase change | DATA_MODEL + API_INTEGRATION |
| OSM / Google Maps change | API_INTEGRATION |
| Database change | DATA_MODEL + API_INTEGRATION |
| Bug fix | CURRENT_STATE + relevant specification |
| Regression testing | TEST_PLAN |
| Version release | CHANGELOG + RELEASE_CHECKLIST |
| ChatGPT → Codex handoff | CHATGPT_HANDOFF + CODEX_INSTRUCTIONS |
| Historical investigation | Explicitly requested historical files only |

## 19. Final Rule

Do not guess when the repository contains the relevant information.

Read the appropriate documentation first, but do not load unrelated documents merely because they exist.

Do not silently change project rules.

Do not modify unrelated code.

Prefer small, reversible, well-scoped changes.
