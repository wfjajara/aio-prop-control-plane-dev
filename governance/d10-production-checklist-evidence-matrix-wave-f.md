# D10 Production Checklist Evidence Matrix — Governance Concurrent AuthZ Stabilization Wave F

**Repository:** `wfjajara/aio-prop-control-plane-dev`  
**Working branch:** `prc-wave1-slo-auth-ux-v1`  
**Draft PR:** `#3` — must remain `DRAFT / OPEN / NO MERGE`  
**Authoritative predecessor:** `governance/d10-production-checklist-evidence-matrix-wave-e1.md`  
**Wave F functional closure head:** `d9842d61fa96d3bc5e9bd07ff17100de5ea9d485`  
**Matrix-freeze authority rule:** this file is authoritative only after B + PRC + the full serialized Wave F Closure rerun successfully on the exact commit that adds this file.  
**Production remains:** `cc53fd576bef0b7c0039723beea44840a2a924bf`  
**Governance target preserved:** `PILOT_GOVERNANCE / LIVE_PRODUCTION_VALIDATED`  
**Protected holds:** `D10-07 = HOLD_AUTHORITY_REQUIRED`; `D10-15 = HOLD_PRODUCTION_PROMOTION_REQUIRED`.

## Wave F root-cause and remediation readback

- The intermittent `P0001` failures were isolated as **per-request JWT context loss**, not a stable RBAC membership/role/permission race. In failed reproductions, `request.jwt.claims`, `auth.jwt().sub`, and `auth.user_id()` disappeared together; membership/role/permission then failed closed only as a consequence. No evidence justified bypassing `authz.subject_has_permission`.
- The validated F2 probe `api_d2.authz_context_probe_f2` observes only presence flags, irreversible subject fingerprints, role/session context, backend PID, membership/role/ALLOW counts, and the result of `subject_has_permission`. It does **not** record JWTs, cookies, Authorization values, raw subjects, emails, or PII.
- Legacy E.2 diagnostics were replaced with F2 and made fail-closed. Any HTTP failure, malformed result, `role != authenticated`, missing user/JWT/claims/request headers/Authorization, fingerprint mismatch, zero membership/role/ALLOW, or `permission_allowed=false` fails the workflow.
- The performance harness now runs the same F2 gate before audit/Admin/load and preserves the official `400 requests / concurrency 20` contract. Wave F requires `400/400`, `0%` load error, and zero `AUTH_JWT_CONTEXT_MISSING`; no retry, load reduction, tolerance increase, or AuthZ bypass was introduced.
- Heavy governance workloads sharing the isolated Neon Data API are no longer triggered concurrently. C/D/E/F are reusable controls and the canonical closure orchestrator executes strictly: `C → D → F → E1 → E2 → E3`. This serializes only governance validation workloads; it does not weaken individual load tests.
- Production, Production RBAC, DIS-19, and DIS-20 were not changed.

## Functional exact-head evidence — `d9842d61fa96d3bc5e9bd07ff17100de5ea9d485`

Independent non-regression:
- Governance Wave B run `34181940592`: **SUCCESS**.
- PRC Wave1 Browser E2E run `34181940562`: **SUCCESS**; Production-real steps remained skipped as required.
- Governance Wave F Closure run `34181940727`: **SUCCESS**.

Serialized closure inside run `34181940727`:
- Wave C job `101922635069`: **SUCCESS**.
- Wave D job `101922916460`: **SUCCESS**.
- Wave F job `101923336021`: **SUCCESS**.
- Wave E run 1 job `101923493367`: **SUCCESS**.
- Wave E run 2 job `101923868644`: **SUCCESS**.
- Wave E run 3 job `101924236670`: **SUCCESS**.

Wave D checkpoint:
- F2 AuthZ context: `400/400`; `role=authenticated` `400/400`; zero missing user/JWT/claims/request headers/Authorization, zero fingerprint mismatch, zero membership/role/ALLOW gaps, zero permission false.
- Audit integrity: update blocked, delete blocked, row intact, chain reproducible; `5017/5017` chained events.
- Admin p95: `369.72 ms` (< `800 ms`).
- Load: `400/400`, `0%` errors, `AUTH_JWT_CONTEXT_MISSING=0`, p95 `447.34 ms`.
- Search remains explicitly validation audit-search and does not close D10-24.

Wave F AuthZ context readback:
- Coherent Wave C target: `400/400`; all AuthZ/context anomaly counters `0`; `role=authenticated` `400/400`; no anomaly samples.
- Cross-branch Wave D target: `400/400`; all AuthZ/context anomaly counters `0`; `role=authenticated` `400/400`; no anomaly samples.
- Evidence artifact id `10039290501`; digest `sha256:12db1c608cd990badf67a7693deb6fb8747e059d9418742fd4b002a540df2540`.

Three consecutive Wave E runs on the same exact head:
- **E1:** boundary F2 `400/400`; performance F2 `400/400`; audit `38/38`; Admin p95 `316.76 ms`; load `400/400`, `0%`, `AUTH_JWT_CONTEXT_MISSING=0`, p95 `361.29 ms`; canary 100%. Artifact `10039331328`, digest `sha256:c874cce26b654ad9f66326a0c962809feed42d97fd09534a711512596d61f754`.
- **E2:** boundary F2 `400/400`; performance F2 `400/400`; audit `39/39`; Admin p95 `334.82 ms`; load `400/400`, `0%`, `AUTH_JWT_CONTEXT_MISSING=0`, p95 `371.42 ms`; canary 100%. Artifact `10039372423`, digest `sha256:dbeed59183c579b3f568f31ac7902dc5fb7c34b9c55976d543436ad65d5da04b`.
- **E3:** boundary F2 `400/400`; performance F2 `400/400`; audit `40/40`; Admin p95 `334.28 ms`; load `400/400`, `0%`, `AUTH_JWT_CONTEXT_MISSING=0`, p95 `390.52 ms`; canary 100%. Artifact `10039415116`, digest `sha256:3927e9154e0cdfd2395347b52ad6a66a55dac78b6bc72b47d6cefc2ef3246b00`.

## Evidence matrix

| ID | Requirement / gate | Classification | Wave F evidence / remaining blocker |
|---|---|---|---|
| D10-01 | Stack contracted/approved | BLOCKED | Dedicated Production-grade provider topology/tier remains unapproved/unproven. |
| D10-02 | Domains / DNS / TLS | BLOCKED | Dedicated Production domain/DNS segregation remains absent. |
| D10-03 | Production secrets | OPEN_SOURCE_FEASIBLE | Provider-side Production secret inventory/environment segregation remains required. |
| D10-04 | DB restore drill | PASS | Existing Neon snapshot restore remains authoritative. |
| D10-05 | Observed RPO/RTO recorded | OPEN_SOURCE_FEASIBLE | Fresh measured RPO remains open. |
| D10-06 | MFA for critical admin profiles | OPEN_SOURCE_FEASIBLE | Mandatory second-factor enforcement + tests remain absent. |
| D10-07 | RBAC matrix — 100% critical permissions | OPEN_SOURCE_FEASIBLE | `HOLD_AUTHORITY_REQUIRED`; Production REVOKEs remain unapplied. |
| D10-08 | Tenant-isolation penetration tests | PASS | Wave C real JWT/Data API suite remains PASS and non-regressed in the Wave F closure. |
| D10-09 | No secrets in repo/build/client JS | PASS | Reproducible full scan remains PASS in Wave C non-regression. |
| D10-10 | CSRF/session fixation/auth-origin review | PASS | Negative suite remains PASS in Wave C non-regression. |
| D10-11 | Rate limits: auth/admin/search/export | OPEN_SOURCE_FEASIBLE | Shared branch contract/integration remains PASS, but no launch `export` surface readback and no Production shared-backend configuration. |
| D10-12 | R2 private object access tests | OPEN_SOURCE_FEASIBLE | Provider-side negative access readback remains absent. |
| D10-13 | Audit mutation prevention | PASS | Three consecutive exact-head E runs plus Wave D prove update/delete blocked, row intact, and reproducible audit chain under the stabilized harness. |
| D10-14 | Dependency/SCA + secret scanning | PASS | Reproducible lock/SCA/secret scans remain PASS. |
| D10-15 | Security headers / CSP | OPEN_SOURCE_FEASIBLE | `HOLD_PRODUCTION_PROMOTION_REQUIRED`; unchanged. |
| D10-16 | Incident runbook + on-call route | OPEN_SOURCE_FEASIBLE | Named human rotation/external provider proof remains open. |
| D10-17 | Production canary/SLO contract | PASS | Existing exact Production SHA canary remains authoritative. |
| D10-18 | PR/production-equivalent Browser E2E | PASS | PRC Browser E2E non-regressed on functional exact head. |
| D10-19 | Real Production Browser E2E | PASS | Existing Production evidence remains authoritative; no Production mutation performed. |
| D10-20 | Exact Production commit readback | PASS | Production remains `cc53fd576bef0b7c0039723beea44840a2a924bf`. |
| D10-21 | Rollback target preserved | PASS | Existing rollback candidates remain available. |
| D10-22 | Admin p95 <= 800 ms staging scenario | PASS | Wave D `369.72 ms`; consecutive E runs `316.76 / 334.82 / 334.28 ms`, all below `800 ms` on the same functional exact head. |
| D10-23 | Customer-safe/read-model p95 <= 500 ms when applicable | OPEN_SOURCE_FEASIBLE | Customer Plane performance gate remains unmaterialized. |
| D10-24 | Search p95 <= 800 ms | OPEN_SOURCE_FEASIBLE | **Explicitly remains OPEN:** tested path is validation audit-search, not generic launch search. |
| D10-25 | No material N+1 + mandatory pagination | PASS | Query review remains PASS with bounded pagination. |
| D10-26 | Load-test baseline before external beta | PASS | Three consecutive exact-head E runs are `400/400`, `0%` error, zero `AUTH_JWT_CONTEXT_MISSING`; p95 `361.29 / 371.42 / 390.52 ms`. No retry, load reduction, or tolerance increase. |
| D10-27 | Minimum observability dashboards | OPEN_SOURCE_FEASIBLE | Remaining launch/provider domains remain open. |
| D10-28 | Incident traceability by deployment + correlation_id + tenant/cohort | PASS | Prior end-to-end evidence remains PASS and Wave C/D non-regression is green. |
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

## Classification totals — Wave F candidate freeze

- `PASS`: **15 / 43**
- `OPEN_SOURCE_FEASIBLE`: **18 / 43**
- `BLOCKED`: **9 / 43**
- `SCOPE_EXCLUDED_BY_AUTHORITY`: **1 / 43**
- Unresolved mandatory D10 items: **27** = `18 OPEN + 9 BLOCKED`.

Only D10-13, D10-22, and D10-26 are promoted from the authoritative Wave E.1 matrix. D10-24 explicitly remains open until a generic launch search surface exists and is benchmarked. DIS-19 and DIS-20 are represented by D10-42/D10-37 and remain independent blockers; they are not double-counted in the arithmetic.

## Promotion decision

**`HOLD_BLOCKERS_OPEN / NO_PROMOTION`**

`LIVE_PRODUCTION_VALIDATED` is **not achieved**. `D10-07 = HOLD_AUTHORITY_REQUIRED`; `D10-15 = HOLD_PRODUCTION_PROMOTION_REQUIRED`; PR #3 must remain Draft/Open/unmerged; Production must remain exactly `cc53fd576bef0b7c0039723beea44840a2a924bf`; Production RBAC remains unapplied; DIS-19 and DIS-20 remain untouched. The next closure wave must attack only the remaining evidence/provider/authority blockers without weakening these controls.
