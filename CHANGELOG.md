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
  `.github/dependabot.yml` (grouped weekly: root + github-actions; vendored
  `.aiox-core` frozen per `ad32442`). `ci.yml` is new; existing wave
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

### Fixed (2026-12-13 maintenance)
- Security headers in `next.config.mjs` (HSTS, nosniff, Referrer-Policy,
  X-Frame-Options DENY, Permissions-Policy); CSP pending staging tests.
- Auth bridge no longer posts session state to `'*'` before manual approval.
- Auth proxy rejects `.`/`..` path segments and encodes each segment.
- Proxy error responses return stable reason codes, not upstream messages.
- Docs: dead link to the internal 2026-12-12 audit (removed in `bdbe7aa`)
  fixed; CI narrative synced to observed 2026-12-13 runs; `verify.mjs`
  now requires `docs/security/README.md` + `scripts/README.md` and checks
  that `docs/README.md` local links resolve.

### Known limitations (tracked in docs/operations/backlog.md)
- Hosted Actions executes on `main` (observed successes and failures on
  2026-12-13; failed runs #12/#40 causes not yet root-caused) — do not
  report "CI green" without an observed run on the commit.
- Preview Neon defaults still hardcoded (auth/data/JWKS, sheet id) — Fase 1
  pending out-of-repo Vercel env confirmation (CEO/ops decision).
- Smoke tests assert existence/guards, not behavior (behavioral = Fase 2).
- Root `next` 15.5.29 / `react`(-dom) 19.3.1 merged (PRs #12/#38/#40);
  remaining Dependabot alerts are in frozen vendored `.aiox-core` manifests.
