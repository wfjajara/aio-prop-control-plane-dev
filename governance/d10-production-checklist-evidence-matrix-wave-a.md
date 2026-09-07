# D10 Production Checklist Evidence Matrix — Governance Promotion Blocker Closure Wave A

**Repository:** `wfjajara/aio-prop-control-plane-dev`  
**Working branch:** `prc-wave1-slo-auth-ux-v1`  
**Authority:** `AIO Prop Intelligence — Control Plane Deployment Plan v0.1`  
**Governance state preserved:** `PILOT_GOVERNANCE / LIVE_PRODUCTION_VALIDATED`  
**Allowed classifications:** `PASS`, `OPEN_SOURCE_FEASIBLE`, `SCOPE_EXCLUDED_BY_AUTHORITY`, `BLOCKED`  
**Policy:** no automatic merge; no automatic promotion; DIS-19 Decision API and DIS-20 Billing remain separate gates.

## Readback context

- PRC Wave1 PR #2 was merged externally during this closure run; merge commit: `cc53fd576bef0b7c0039723beea44840a2a924bf`.
- Vercel Production reached that exact commit and the real 10-sample canary passed.
- Real Production browser E2E failed at signup with Better Auth `403 INVALID_ORIGIN`.
- Closure patch commit `ff80736e24d989b1ecedf8ea4b3c399d11c83c6f` is restricted to this branch/Preview. It validates browser requests as same-origin and normalizes only the upstream Neon Auth Origin; it does not disable origin/CSRF checks.
- Production is not changed by the closure patch unless an explicit future promotion is authorized.

## Evidence matrix

| ID | Official requirement / gate | Classification | Evidence / blocker | Closure condition |
|---|---|---|---|---|
| D10-01 | Stack contracted/approved | BLOCKED | Authority requires dedicated Production-grade provider topology; current Vercel team is Hobby and Neon project reports `free_v3`. | Approved production stack and provider tier/topology evidence. |
| D10-02 | Domains / DNS / TLS | BLOCKED | Production currently uses project `*-dev` Vercel aliases; no segregated Production domain/DNS evidence was found. TLS/HSTS alone is insufficient for the official topology requirement. | Production domain + DNS + TLS readback. |
| D10-03 | Production secrets | OPEN_SOURCE_FEASIBLE | Runtime is operational, but a complete environment-secret inventory/segregation readback is not exposed by the available source surface. | Provider-side inventory proving environment segregation and no client exposure. |
| D10-04 | DB restore drill | PASS | Neon has a manual snapshot `snap-noisy-smoke-ac02ikne`; default `development` branch records `restore_status=finalized` and `restored_from` that snapshot. | None for drill existence. |
| D10-05 | Observed RPO/RTO recorded | OPEN_SOURCE_FEASIBLE | Restore evidence exists, but observed RPO/RTO values were not found in authoritative artifacts. | Record measured RPO and RTO from drill. |
| D10-06 | MFA for critical admin profiles | OPEN_SOURCE_FEASIBLE | Production MFA proof was not found; D1 authority explicitly requires Production re-evaluation of the auth provider. | Production MFA configuration + positive/negative test evidence. |
| D10-07 | RBAC matrix — 100% critical permissions | OPEN_SOURCE_FEASIBLE | Tenant-context fail-closed behavior is proven in PR E2E, but no complete 100% critical-permission matrix readback was found. | Full allow/deny RBAC suite and access review. |
| D10-08 | Tenant-isolation penetration tests | OPEN_SOURCE_FEASIBLE | No complete penetration-test artifact found in current source/provider surfaces. | Basic cross-tenant penetration suite PASS. |
| D10-09 | No secrets in repo/build/client JS | OPEN_SOURCE_FEASIBLE | No complete secret-scan artifact covering repo + build output + client bundle found. | Secret scan + client/build artifact scan PASS. |
| D10-10 | CSRF/session fixation/auth-origin review | BLOCKED | Real Production E2E failed `403 INVALID_ORIGIN`. Branch patch is not promoted and therefore cannot close Production validation. | Patch reviewed + branch browser E2E PASS + explicit authorized deployment + real Production browser E2E PASS. |
| D10-11 | Rate limits: auth/admin/search/export | OPEN_SOURCE_FEASIBLE | No authoritative rate-limit evidence found for all four official surfaces. | Config + abuse tests + readback. |
| D10-12 | R2 private object access tests | OPEN_SOURCE_FEASIBLE | Official requirement exists; no current R2 access-policy test artifact found. | Private-by-default policy + negative access tests. |
| D10-13 | Audit mutation prevention | OPEN_SOURCE_FEASIBLE | No complete immutable-audit mutation test readback found. | Mutation-prevention tests PASS. |
| D10-14 | Dependency/SCA + secret scanning | OPEN_SOURCE_FEASIBLE | Base app install reported 0 vulnerabilities in PRC workflow, but transient Playwright install reported one high-severity finding and no complete SCA/secret-scan gate is materialized. | Locked dependency/SCA + secret scan PASS with tooling risk disposition. |
| D10-15 | Security headers / CSP | OPEN_SOURCE_FEASIBLE | HSTS observed in Production canary response; full CSP/header policy evidence not found. | Automated header/CSP test PASS. |
| D10-16 | Incident runbook + on-call route | OPEN_SOURCE_FEASIBLE | Requirement is authoritative; no complete operational readback found. | Runbook, severity routing, owner/on-call evidence. |
| D10-17 | Production canary/SLO contract | PASS | Exact Production commit `cc53fd...` returned `CANARY_PASS`: 10 samples, 100% availability, 0% error, p95 below 1500 ms contract threshold. | None for this canary gate. |
| D10-18 | PR/production-equivalent Browser E2E | PASS | PR run passed 2 sessions, sign-in/out, refresh, tenant-context fail-closed and 10-sample canary. | None for PR-equivalent gate. |
| D10-19 | Real Production Browser E2E | BLOCKED | Push workflow on merge commit failed signup with `INVALID_ORIGIN`. | Real Production E2E PASS on explicitly authorized deployed fix. |
| D10-20 | Exact Production commit readback | PASS | Canary reported exact merge SHA `cc53fd576bef0b7c0039723beea44840a2a924bf`. | None for identity readback. |
| D10-21 | Rollback target preserved | PASS | Vercel retains prior Production deployments as rollback candidates while current Production is READY. | Maintain rollback candidate through future authorized promotion. |
| D10-22 | Admin p95 <= 800 ms staging scenario | OPEN_SOURCE_FEASIBLE | Production canary p95 is favorable, but it is not equivalent to the authority’s defined Admin staging read scenario. | Run official Admin performance scenario. |
| D10-23 | Customer-safe/read-model p95 <= 500 ms when applicable | OPEN_SOURCE_FEASIBLE | No authoritative Customer Plane performance gate readback found. | Execute when Customer Plane launch scope makes it applicable. |
| D10-24 | Search p95 <= 800 ms | OPEN_SOURCE_FEASIBLE | No dedicated search benchmark artifact found. | Search performance test PASS. |
| D10-25 | No material N+1 + mandatory pagination | OPEN_SOURCE_FEASIBLE | No complete source/performance proof found. | Query review + pagination tests. |
| D10-26 | Load-test baseline before external beta | OPEN_SOURCE_FEASIBLE | No launch-grade load-test baseline found. | Record load baseline and thresholds. |
| D10-27 | Minimum observability dashboards | OPEN_SOURCE_FEASIBLE | Canary/health exist, but full official dashboard set (API/auth/DB/billing/entitlements/publishing/sync/jobs/search/incidents/spend) is not evidenced. | Dashboard/alert readback for all official domains. |
| D10-28 | Incident traceability by deployment + correlation_id + tenant/cohort | OPEN_SOURCE_FEASIBLE | Full end-to-end traceability proof not found. | Synthetic incident trace PASS. |
| D10-29 | Sentry alerts | OPEN_SOURCE_FEASIBLE | No provider-side alert-policy readback found. | Required alert rules enabled and test-fired. |
| D10-30 | PostHog privacy settings | OPEN_SOURCE_FEASIBLE | No provider-side privacy/configuration readback found. | Production privacy settings + event allowlist/sampling readback. |
| D10-31 | Support escalation | OPEN_SOURCE_FEASIBLE | No production support escalation readback found. | Escalation route + owner + test. |
| D10-32 | M0/M1/M2 status adequate to launch scope | BLOCKED | Complete launch-scope acceptance readback was not found; authority requires explicit adequate status. | Reconcile M0/M1/M2 acceptance for launch scope. |
| D10-33 | Audit trail verified | OPEN_SOURCE_FEASIBLE | No launch-grade audit verification artifact found. | Audit chain integrity/readback PASS. |
| D10-34 | SLO dashboards | OPEN_SOURCE_FEASIBLE | PRC canary contract exists and passes, but full SLO dashboard/alert readback is not materialized. | Dashboard + alert thresholds + test incident. |
| D10-35 | Cost alerts / hard limits | BLOCKED | Authority requires spend controls; current provider tiers/topology do not show approved Production spend controls. | Vercel/Neon and remaining provider alerts/caps readback. |
| D10-36 | Legal/privacy/terms readiness | BLOCKED | No launch-authority evidence found in current operational/source surfaces; this is not inferable from code. | Approved legal/privacy/terms readiness artifact. |
| D10-37 | Stripe live webhook validated | BLOCKED | Kept separate under DIS-20 Billing; PRC Wave1 explicitly did not start DIS-20 closure. | DIS-20 gate independently PASS. |
| D10-38 | Email domain verified | OPEN_SOURCE_FEASIBLE | No SPF/DKIM/DMARC production-domain readback found. | Production mail-domain validation. |
| D10-39 | R2 private policies | OPEN_SOURCE_FEASIBLE | No provider-side policy readback found. | Bucket policy + access tests PASS. |
| D10-40 | Production DB/project segregation | BLOCKED | Authority calls for a dedicated Production Neon project; only `aio-prop-control-plane-dev` project was found, with validation branches inside it. | Dedicated Production project + credentials + environment readback. |
| D10-41 | Dedicated Production-grade Vercel topology | BLOCKED | Authority calls for dedicated Pro topology; current Vercel team reports Hobby and project name remains `aio-prop-control-plane-dev`. | Approved dedicated Production project/tier/topology. |
| D10-42 | Decision API governance | BLOCKED | Kept separate under DIS-19 Decision API; no closure was started by PRC Wave1. | DIS-19 gate independently PASS. |
| D10-43 | Microservices / Kubernetes / dedicated search cluster / enterprise warehouse / dedicated SIEM / multi-region active-active / full CRM automation / separate policy engine / mandatory Terraform / autonomous admin mutations | SCOPE_EXCLUDED_BY_AUTHORITY | Explicitly deferred by the Deployment Plan authority. | No D10 closure required unless authority is versioned. |

## Separate gate ledger

| Gate | Classification | Rule |
|---|---|---|
| DIS-19 — Decision API | BLOCKED | Must close independently; cannot be inferred from PRC Wave1 or D10 evidence. |
| DIS-20 — Billing | BLOCKED | Must close independently; Stripe Live/payment truth cannot be inferred from PRC Wave1. |

## Promotion-decision rule

Do **not** promote while any mandatory D10 item is `BLOCKED`, while DIS-19/DIS-20 remain unresolved for their applicable promotion scope, or while Real Production Browser E2E is not PASS. A future Promotion Decision may be recalculated only after branch readback and, if explicitly authorized, Production readback of the exact deployed fix.
