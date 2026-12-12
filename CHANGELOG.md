# Changelog

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This repository has no tags or releases yet; entries below are seeded from
git history headlines only (no invented backfill).

## [Unreleased]

### Added
- Structure wave (P0/P1 adapted): docs index, operations docs (backlog,
  verification, env-baseline, aiox-runtime), architecture doc, formal
  2026-12-12 inventory/audit/review report, CHANGELOG, LICENSE,
  .editorconfig/.nvmrc/.gitattributes, `scripts/verify.mjs` local gate,
  `.github/workflows/ci.yml` (verify + build on PR/push to main),
  `.github/dependabot.yml` (grouped weekly: root, vendored `.aiox-core`,
  health-dashboard, github-actions). `ci.yml` is new; existing wave
  workflows kept and hardened.
- Smoke gate + `npm test` entrypoint (commit `fd37e6e`) predates this wave.

### Fixed
- **Removed scaffold endpoint `GET /api/wave2-auth-closure`** (public,
  created real Neon users/tenant writes; only guard was `VERCEL_ENV`) and
  its `?wave2=auth-closure` branch in `app/page.js`. Guarded by smoke test
  + verify; `wave2-auth-e2e.yml` now asserts the 404. Standalone diagnosis
  remains in `scripts/wave2-browser-e2e.mjs`.
- Removed tracked root trigger markers (`wave2-auth-closure-trigger*.txt`).
- `NEON_AUTH_BASE_URL` env override for the Neon Auth proxy (both auth
  routes); hardcoded preview fallback kept transitionally until the Vercel
  env is confirmed (Fase 1 makes it fail-fast).
- `.env.example` rewritten with the real app variables (was a generic AIOX
  template: none of its 18 keys are read by this app).
- Workflows hardened: `permissions: contents: read` everywhere,
  `persist-credentials: false`, concurrency, `npm ci`, Node pinned via
  `.nvmrc` (24), runner `ubuntu-24.04`.
- `.gitignore`: `.env.*` (except example), credential files, `.next/`,
  `.vercel/`, `coverage/`, `test-results/`, `playwright-report/`.
- `core-config.yaml` Windows settings (docker_mcp/coderabbit off).

### Known limitations (tracked in docs/operations/backlog.md)
- GitHub Actions does not execute (account billing) — local gate only.
- Preview Neon defaults still hardcoded (auth/data/JWKS, sheet id).
- Smoke tests assert existence, not behavior (behavioral = Fase 2).
- Root `next` has 1 critical audit alert; fix PR #12 in Dependabot triage.
