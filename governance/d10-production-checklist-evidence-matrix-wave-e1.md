# D10 Production Checklist Evidence Matrix — Governance Promotion Blocker Closure Wave E.1

**Repository:** `wfjajara/aio-prop-control-plane-dev`  
**Working branch:** `prc-wave1-slo-auth-ux-v1`  
**Draft PR:** `#3` — must remain `DRAFT / OPEN / NO MERGE`  
**Wave E.1 code exact head:** `2fe23199efdd0656c6b289f09a5d99beafdecd16`  
**Production remains:** `cc53fd576bef0b7c0039723beea44840a2a924bf`  
**Governance state preserved:** `PILOT_GOVERNANCE / LIVE_PRODUCTION_VALIDATED`  
**Protected holds:** `D10-07 = HOLD_AUTHORITY_REQUIRED`; `D10-15 = HOLD_PRODUCTION_PROMOTION_REQUIRED`.

## Wave E.1 execution readback

- The load harness was instrumented without changing the official load contract: `400 requests / concurrency 20`, error tolerance unchanged at `<= 1%`.
- First instrumented reproduction on exact head `067625b40b2611926b8f4abd55356a3c8f9226d1`: 381 HTTP 200 + 19 HTTP 400, `4.75%` error, all 19 failures PostgreSQL `P0001`; successful p95 `252 ms`; throughput `82.52 rps`. Artifact id `10037195865`, digest `sha256:e2eac87c6b6eae27e297397aab0d504d552cb2016fa0c9789311c44d12fe399a`.
- Database readback proved current validation membership + `read_only_executive` + `audit.read = ALLOW`; `audit_recent` and `audit_search_probe` can emit `P0001` only through their explicit `AUTHZ_DENIED` guard. No retry, load reduction, tolerance increase, RBAC bypass, or Production mutation was introduced.
- Secure shared limiter branch contract was implemented server-to-server with bearer authentication, hashed subjects, fail-closed `503` behavior, and no anonymous exposure of `aio_ops.rate_limit_consume`.
- Integrated branch launch surfaces: pre-auth/auth (`app/api/auth/[...path]`), session/admin (`app/api/a2-session/[resource]`), and bearer A2 (`app/api/a2/[resource]`). Shared enforcement can be required by `AIO_REQUIRE_SHARED_RATE_LIMIT=1`; absent shared configuration retains compatibility fallback and does not mutate Production.
- Exact-head Wave E run `34176073738` on `2fe23199...`: `SUCCESS`. Shared rate-limiter server-to-server contract PASS, route integration PASS, build PASS, isolated server PASS, performance/audit/load PASS, query review PASS, exact-head canary PASS.
- Wave E metrics: audit update blocked=true; delete blocked=true; row intact=true; chain reproducible=true. Admin `120` samples p95 `187.88 ms`. Validation audit-search `120` samples p95 `166.19 ms`. Load `400/400` HTTP 200, `0` failures, `0%` error, p95 `496.59 ms`, throughput `75.5 rps`. Canary availability `100%`, error rate `0%`, p95 `219.37 ms`.
- Wave E evidence artifact id `10037303521`, digest `sha256:297f872ebe34b139a1edb0c17d7a49b82110a6c8640419488f75b6e254026396`.
- Browser E2E run `34176073668`: `SUCCESS` on exact head `2fe23199...`; branch production-equivalent browser E2E + 10-sample canary PASS.
- Governance B run `34176073803`: `SUCCESS`. Governance C run `34176073678`: `SUCCESS`.
- Governance D regression run `34176073649`: first failed because its separate isolated branch `br-purple-wave-acpk2ife` retained the old ambiguous read-only fixture. That isolated fixture was aligned without Production mutation and rerun. The rerun advanced through auth/bind/audit/admin/search but reproduced `19/400` HTTP 400 `P0001` failures (`4.75%`) under load. Therefore Wave D regression remains FAIL-CLOSED; it is not represented as green.

## Evidence matrix

| ID | Requirement / gate | Classification | Wave E.1 evidence / remaining blocker |
|---|---|---|---|
| D10-01 | Stack contracted/approved | BLOCKED | Dedicated Production-grade provider topology/tier remains unapproved/unproven. |
| D10-02 | Domains / DNS / TLS | BLOCKED | Dedicated Production domain/DNS segregation remains absent. |
| D10-03 | Production secrets | OPEN_SOURCE_FEASIBLE | Repo/history/build/client scans pass; provider-side Production secret inventory/environment segregation remains required. |
| D10-04 | DB restore drill | PASS | Existing Neon snapshot restore remains finalized and authoritative. |
| D10-05 | Observed RPO/RTO recorded | OPEN_SOURCE_FEASIBLE | Restore timing known; fresh measured RPO remains open. |
| D10-06 | MFA for critical admin profiles | OPEN_SOURCE_FEASIBLE | Mandatory second-factor enforcement and positive/negative tests remain absent. |
| D10-07 | RBAC matrix — 100% critical permissions | OPEN_SOURCE_FEASIBLE | `HOLD_AUTHORITY_REQUIRED`; corrective Production REVOKEs remain unapplied by authority. |
| D10-08 | Tenant-isolation penetration tests | PASS | Wave C real JWT/Data API suite remains PASS. |
| D10-09 | No secrets in repo/build/client JS | PASS | Full tracked/history/build/client scan remains PASS. |
| D10-10 | CSRF/session fixation/auth-origin review | PASS | Negative suite remains PASS. |
| D10-11 | Rate limits: auth/admin/search/export | OPEN_SOURCE_FEASIBLE | Secure shared server-to-server contract and auth/a2-session/a2 route integration PASS on branch. Official full gate remains open because no launch `export` surface is materialized/read back and shared backend is not Production-configured. No anonymous DB RPC exposed. |
| D10-12 | R2 private object access tests | OPEN_SOURCE_FEASIBLE | Provider-side negative access readback remains absent. |
| D10-13 | Audit mutation prevention | PASS | Exact-head Wave E.1 proves update blocked, delete blocked, row intact and reproducible chain, with full Wave E workflow green. |
| D10-14 | Dependency/SCA + secret scanning | PASS | Reproducible lock/SCA/secret scans remain PASS. |
| D10-15 | Security headers / CSP | OPEN_SOURCE_FEASIBLE | `HOLD_PRODUCTION_PROMOTION_REQUIRED`; branch/runtime contract passes but Production is intentionally unchanged. |
| D10-16 | Incident runbook + on-call route | OPEN_SOURCE_FEASIBLE | Synthetic paging passes; named human rotation/external provider proof remains open. |
| D10-17 | Production canary/SLO contract | PASS | Existing exact Production SHA canary remains PASS. |
| D10-18 | PR/production-equivalent Browser E2E | PASS | Exact-head Wave E.1 Browser E2E run `34176073668` SUCCESS. |
| D10-19 | Real Production Browser E2E | PASS | Existing controlled current-Production browser evidence remains authoritative; no new Production mutation was performed. |
| D10-20 | Exact Production commit readback | PASS | Production identity remains `cc53fd576bef0b7c0039723beea44840a2a924bf`. |
| D10-21 | Rollback target preserved | PASS | Prior Production deployments remain available as rollback candidates. |
| D10-22 | Admin p95 <= 800 ms staging scenario | PASS | Exact-head Wave E.1 authenticated admin benchmark: 120 samples, p95 `187.88 ms` <= `800 ms`. |
| D10-23 | Customer-safe/read-model p95 <= 500 ms when applicable | OPEN_SOURCE_FEASIBLE | Customer Plane performance gate remains unmaterialized. |
| D10-24 | Search p95 <= 800 ms | OPEN_SOURCE_FEASIBLE | Measured p95 `166.19 ms`, but tested surface is explicitly validation audit-search, not generic launch search; kept open by contract. |
| D10-25 | No material N+1 + mandatory pagination | PASS | Exact-head query review remains PASS: 7 launch API files, zero material N+1 findings, bounded pagination. |
| D10-26 | Load-test baseline before external beta | PASS | Exact-head Wave E.1: 400 requests / concurrency 20, 400 HTTP 200, 0 failures, 0% error, p95 `496.59 ms`, throughput `75.5 rps`; load/tolerance contract unchanged. |
| D10-27 | Minimum observability dashboards | OPEN_SOURCE_FEASIBLE | Branch materialization exists; remaining launch/provider domains remain open. |
| D10-28 | Incident traceability by deployment + correlation_id + tenant/cohort | PASS | Prior end-to-end incident trace remains PASS. |
| D10-29 | Sentry alerts | OPEN_SOURCE_FEASIBLE | Provider-side Sentry rules/test-fire remain open. |
| D10-30 | PostHog privacy settings | OPEN_SOURCE_FEASIBLE | Provider-side Production privacy configuration remains open. |
| D10-31 | Support escalation | OPEN_SOURCE_FEASIBLE | Role-based route exists; named tested launch contact path remains open. |
| D10-32 | M0/M1/M2 status adequate to launch scope | BLOCKED | Launch-scope acceptance reconciliation remains missing. |
| D10-33 | Audit trail verified | OPEN_SOURCE_FEASIBLE | Launch-grade audit-chain integrity beyond validation scope remains open. |
| D10-34 | SLO dashboards | OPEN_SOURCE_FEASIBLE | Branch SLO/observability contract exists; full dashboard/provider integration remains incomplete. |
| D10-35 | Cost alerts / hard limits | BLOCKED | Approved Production spend controls remain missing. |
| D10-36 | Legal/privacy/terms readiness | BLOCKED | Launch authority evidence remains missing. |
| D10-37 | Stripe live webhook validated | BLOCKED | Separate DIS-20 Billing gate; untouched. |
| D10-38 | Email domain verified | OPEN_SOURCE_FEASIBLE | Production SPF/DKIM/DMARC readback remains open. |
| D10-39 | R2 private policies | OPEN_SOURCE_FEASIBLE | Provider-side policy/access tests remain open. |
| D10-40 | Production DB/project segregation | BLOCKED | Dedicated Production Neon project remains absent. |
| D10-41 | Dedicated Production-grade Vercel topology | BLOCKED | Dedicated Production-grade Vercel topology remains absent. |
| D10-42 | Decision API governance | BLOCKED | Separate DIS-19 gate; untouched. |
| D10-43 | Deferred infrastructure scope per authority | SCOPE_EXCLUDED_BY_AUTHORITY | Authority-excluded infrastructure remains outside closure scope. |

## Classification totals after Wave E.1

- `PASS`: **15 / 43**
- `OPEN_SOURCE_FEASIBLE`: **18 / 43**
- `BLOCKED`: **9 / 43**
- `SCOPE_EXCLUDED_BY_AUTHORITY`: **1 / 43**

Wave E.1 promotes exactly three new top-level gates: **D10-13, D10-22, D10-26**. D10-11 materially advances but remains open because the official `auth/admin/search/export` coverage is not integral. D10-24 remains open because the tested search path is a validation audit-search probe rather than generic launch search.

## Regression disposition

- Wave B: PASS on `2fe23199...`.
- Wave C: PASS on `2fe23199...`.
- Wave E: PASS on `2fe23199...`.
- Browser E2E: PASS on `2fe23199...`.
- Wave D: FAIL-CLOSED on the separate `br-purple-wave-acpk2ife` validation Data API, reproducing intermittent `P0001/AUTHZ_DENIED` at 4.75% under the same 400x20 contract after its stale fixture was corrected. This divergence is retained as an active validation-environment blocker, not hidden or normalized into PASS.

## Promotion decision

**`HOLD_BLOCKERS_OPEN / NO_PROMOTION`**

Unresolved mandatory items decrease from 30 to **27** (`18 OPEN_SOURCE_FEASIBLE + 9 BLOCKED`). `D10-07 = HOLD_AUTHORITY_REQUIRED`; `D10-15 = HOLD_PRODUCTION_PROMOTION_REQUIRED`; D10-11 and D10-24 remain open; DIS-19 and DIS-20 remain independently blocked. PR #3 must remain Draft/Open/unmerged. Production and Production DB remain unchanged.
