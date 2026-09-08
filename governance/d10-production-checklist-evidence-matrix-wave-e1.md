# D10 Production Checklist Evidence Matrix — Governance Promotion Blocker Closure Wave E.1

**Repository:** `wfjajara/aio-prop-control-plane-dev`  
**Working branch:** `prc-wave1-slo-auth-ux-v1`  
**Draft PR:** `#3` — must remain `DRAFT / OPEN / NO MERGE`  
**Wave E.1 final-head predecessor:** `1801cda1f697d577fa895e68956f8fb507b969ca`  
**Production remains:** `cc53fd576bef0b7c0039723beea44840a2a924bf`  
**Governance state preserved:** `PILOT_GOVERNANCE / LIVE_PRODUCTION_VALIDATED`  
**Protected holds:** `D10-07 = HOLD_AUTHORITY_REQUIRED`; `D10-15 = HOLD_PRODUCTION_PROMOTION_REQUIRED`.

## Wave E.1 execution readback

- The load harness was instrumented without changing the official contract: `400 requests / concurrency 20`; error tolerance remains `<= 1%`.
- Initial instrumented reproduction on `067625b4...`: `381` HTTP 200 + `19` HTTP 400, `4.75%` error; every failure bucket was PostgreSQL `P0001`. Successful p95 `252 ms`; throughput `82.52 rps`. No retry, load reduction, tolerance increase, RBAC bypass, or Production mutation was introduced.
- Database readback proved validation membership + `read_only_executive` + `audit.read = ALLOW`; the tested RPCs emit `P0001` through their explicit `AUTHZ_DENIED` guard. The active defect is intermittent authorization-context denial under concurrent Data API load; evidence does not justify bypassing that guard.
- Secure shared rate-limiter branch contract was implemented server-to-server using bearer authentication, hashed subjects and fail-closed `503`; `aio_ops.rate_limit_consume` was not exposed anonymously.
- Branch integration covers pre-auth/auth (`app/api/auth/[...path]`), session/admin (`app/api/a2-session/[resource]`) and bearer A2 (`app/api/a2/[resource]`). `AIO_REQUIRE_SHARED_RATE_LIMIT=1` makes missing shared infrastructure fail closed. Production configuration remains unchanged.
- Code head `2fe23199...` had one Wave E run `34176073738` SUCCESS: audit integrity PASS; Admin p95 `187.88 ms`; validation audit-search p95 `166.19 ms`; load `400/400`, `0%` error, p95 `496.59 ms`, throughput `75.5 rps`; canary 100% availability / 0% error. Browser E2E, Governance B and Governance C also passed on that head.
- Governance D on its separate `br-purple-wave-acpk2ife` environment reproduced `19/400` `P0001` failures (`4.75%`) after its stale fixture was corrected.
- Crucially, the matrix-freeze exact head `1801cda1...` reran the same Wave E contract and failed closed with `18/400` HTTP 400 `P0001` failures (`4.5%`), despite shared limiter contract PASS, route-integration PASS, build PASS, audit integrity PASS, Admin p95 `122.82 ms`, validation audit-search p95 `121.93 ms`, and successful-load p95 `180.05 ms`. Artifact id `10037407819`, digest `sha256:fe19a0ca066e1ee15dc084798777f8302a1cbb30459c5a2d9b4f1dec22f9d463`.
- Therefore the required exact-head integral workflow condition is not satisfied. No new top-level PASS is emitted in the authoritative Wave E.1 freeze.

## Evidence matrix

| ID | Requirement / gate | Classification | Wave E.1 evidence / remaining blocker |
|---|---|---|---|
| D10-01 | Stack contracted/approved | BLOCKED | Dedicated Production-grade provider topology/tier remains unapproved/unproven. |
| D10-02 | Domains / DNS / TLS | BLOCKED | Dedicated Production domain/DNS segregation remains absent. |
| D10-03 | Production secrets | OPEN_SOURCE_FEASIBLE | Provider-side Production secret inventory/environment segregation remains required. |
| D10-04 | DB restore drill | PASS | Existing Neon snapshot restore remains authoritative. |
| D10-05 | Observed RPO/RTO recorded | OPEN_SOURCE_FEASIBLE | Fresh measured RPO remains open. |
| D10-06 | MFA for critical admin profiles | OPEN_SOURCE_FEASIBLE | Mandatory second-factor enforcement + tests remain absent. |
| D10-07 | RBAC matrix — 100% critical permissions | OPEN_SOURCE_FEASIBLE | `HOLD_AUTHORITY_REQUIRED`; Production REVOKEs remain unapplied. |
| D10-08 | Tenant-isolation penetration tests | PASS | Prior Wave C real JWT/Data API suite remains PASS. |
| D10-09 | No secrets in repo/build/client JS | PASS | Existing full scan remains PASS. |
| D10-10 | CSRF/session fixation/auth-origin review | PASS | Existing negative suite remains PASS. |
| D10-11 | Rate limits: auth/admin/search/export | OPEN_SOURCE_FEASIBLE | Secure shared server-to-server contract + auth/a2-session/a2 integration PASS on branch, but no launch `export` surface is materialized/read back and shared backend is not Production-configured. |
| D10-12 | R2 private object access tests | OPEN_SOURCE_FEASIBLE | Provider-side negative access readback remains absent. |
| D10-13 | Audit mutation prevention | OPEN_SOURCE_FEASIBLE | Assertions repeatedly pass (update/delete blocked, row intact, chain reproducible), but authoritative exact-head Wave E workflow is not integral-green; promotion withheld by contract. |
| D10-14 | Dependency/SCA + secret scanning | PASS | Existing reproducible lock/SCA/secret scans remain PASS. |
| D10-15 | Security headers / CSP | OPEN_SOURCE_FEASIBLE | `HOLD_PRODUCTION_PROMOTION_REQUIRED`; unchanged. |
| D10-16 | Incident runbook + on-call route | OPEN_SOURCE_FEASIBLE | Named human rotation/external provider proof remains open. |
| D10-17 | Production canary/SLO contract | PASS | Existing exact Production SHA canary remains PASS. |
| D10-18 | PR/production-equivalent Browser E2E | PASS | Browser E2E passed on code head and matrix-freeze head. |
| D10-19 | Real Production Browser E2E | PASS | Existing Production evidence remains authoritative; no Production mutation performed. |
| D10-20 | Exact Production commit readback | PASS | Production remains `cc53fd576bef0b7c0039723beea44840a2a924bf`. |
| D10-21 | Rollback target preserved | PASS | Existing rollback candidates remain available. |
| D10-22 | Admin p95 <= 800 ms staging scenario | OPEN_SOURCE_FEASIBLE | Admin threshold passed repeatedly (`187.88 ms`, later `122.82 ms`), but top-level promotion is withheld until exact-head workflow is integral-green. |
| D10-23 | Customer-safe/read-model p95 <= 500 ms when applicable | OPEN_SOURCE_FEASIBLE | Customer Plane performance gate remains unmaterialized. |
| D10-24 | Search p95 <= 800 ms | OPEN_SOURCE_FEASIBLE | Tested path remains explicitly validation audit-search, not generic launch search. |
| D10-25 | No material N+1 + mandatory pagination | PASS | Query review remains PASS with bounded pagination. |
| D10-26 | Load-test baseline before external beta | OPEN_SOURCE_FEASIBLE | One exact code-head run passed 400/400, but final matrix-head rerun failed `18/400 = 4.5%` with `P0001`; reproducibility requirement is not met. |
| D10-27 | Minimum observability dashboards | OPEN_SOURCE_FEASIBLE | Remaining launch/provider domains remain open. |
| D10-28 | Incident traceability by deployment + correlation_id + tenant/cohort | PASS | Prior end-to-end evidence remains PASS. |
| D10-29 | Sentry alerts | OPEN_SOURCE_FEASIBLE | Provider-side Sentry rules/test-fire remain open. |
| D10-30 | PostHog privacy settings | OPEN_SOURCE_FEASIBLE | Provider-side Production privacy configuration remains open. |
| D10-31 | Support escalation | OPEN_SOURCE_FEASIBLE | Named tested launch contact path remains open. |
| D10-32 | M0/M1/M2 status adequate to launch scope | BLOCKED | Launch-scope acceptance reconciliation remains missing. |
| D10-33 | Audit trail verified | OPEN_SOURCE_FEASIBLE | Launch-grade audit-chain integrity beyond validation remains open. |
| D10-34 | SLO dashboards | OPEN_SOURCE_FEASIBLE | Full dashboard/provider integration remains incomplete. |
| D10-35 | Cost alerts / hard limits | BLOCKED | Approved Production spend controls remain missing. |
| D10-36 | Legal/privacy/terms readiness | BLOCKED | Launch authority evidence remains missing. |
| D10-37 | Stripe live webhook validated | BLOCKED | Separate DIS-20 Billing gate; untouched. |
| D10-38 | Email domain verified | OPEN_SOURCE_FEASIBLE | Production SPF/DKIM/DMARC readback remains open. |
| D10-39 | R2 private policies | OPEN_SOURCE_FEASIBLE | Provider-side policy/access tests remain open. |
| D10-40 | Production DB/project segregation | BLOCKED | Dedicated Production Neon project remains absent. |
| D10-41 | Dedicated Production-grade Vercel topology | BLOCKED | Dedicated Production-grade topology remains absent. |
| D10-42 | Decision API governance | BLOCKED | Separate DIS-19 gate; untouched. |
| D10-43 | Deferred infrastructure scope per authority | SCOPE_EXCLUDED_BY_AUTHORITY | Authority-excluded infrastructure remains outside closure scope. |

## Classification totals — authoritative Wave E.1 freeze

- `PASS`: **12 / 43**
- `OPEN_SOURCE_FEASIBLE`: **21 / 43**
- `BLOCKED`: **9 / 43**
- `SCOPE_EXCLUDED_BY_AUTHORITY`: **1 / 43**

No new top-level D10 PASS is emitted. D10-13 and D10-22 have strong positive sub-gate evidence but remain open because the integral exact-head gate is red. D10-26 remains open because the load result is not reproducible. D10-11 remains open because full `auth/admin/search/export` coverage is not integral. D10-24 remains open because generic launch search has not been tested.

## Promotion decision

**`HOLD_BLOCKERS_OPEN / NO_PROMOTION`**

`D10-07 = HOLD_AUTHORITY_REQUIRED`; `D10-15 = HOLD_PRODUCTION_PROMOTION_REQUIRED`; DIS-19 and DIS-20 remain independently blocked. PR #3 must remain Draft/Open/unmerged. Production and Production DB remain unchanged. The next technical blocker is reproducible elimination of concurrent `P0001/AUTHZ_DENIED` without retries, weaker gates, load reduction, or authorization bypass.
