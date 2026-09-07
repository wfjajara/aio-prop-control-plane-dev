# D10 Production Checklist Evidence Matrix — Governance Promotion Blocker Closure Wave B

**Repository:** `wfjajara/aio-prop-control-plane-dev`  
**Working branch:** `prc-wave1-slo-auth-ux-v1`  
**Draft PR:** `#3` — `DRAFT / OPEN / NO MERGE`  
**Wave B validated head:** `b99d401dd1a1d4593241029c880564416e8bc084`  
**Production remains:** `cc53fd576bef0b7c0039723beea44840a2a924bf`  
**Governance state preserved:** `PILOT_GOVERNANCE / LIVE_PRODUCTION_VALIDATED`  
**Allowed classifications:** `PASS`, `OPEN_SOURCE_FEASIBLE`, `SCOPE_EXCLUDED_BY_AUTHORITY`, `BLOCKED`  
**Separate gates:** DIS-19 Decision API and DIS-20 Billing are not touched by Wave B.

## Wave B readback summary

- Governance Wave B workflow run `34165487955`: `SUCCESS`.
- Evidence artifact: `governance-wave-b-evidence-34165487955`, artifact id `10034007598`, digest `sha256:e6251221e054bcd64b1d018379fd68d57f6234bc83f5ea6d69c787256d85bb97`.
- SCA production dependency gate: PASS.
- Static security / RBAC / rate-limit gate: PASS.
- Session-isolation + abuse rate-limit test: PASS.
- Production-equivalent build: PASS.
- Production-equivalent runtime security-header readback: PASS.
- Branch Preview for `b99d401d...`: Vercel `READY`, `target=null`.
- Vercel Production remains exact SHA `cc53fd...`; Wave B did not promote or modify Production.
- RBAC defect found on current DB: five critical `api_a2` RPCs exposed `EXECUTE` to `PUBLIC`. The corrective REVOKE set was validated successfully only on isolated Neon branch `governance-wave-b-rbac-validate` (`br-long-haze-ac7h9ix6`), preserving Production.
- Restore evidence records an 8-second upper-bound control-plane restore interval for the prior drill. Fresh marker-based RPO validation could not complete because the snapshot quota is exhausted; current automatic snapshot schedule is empty.

## Evidence matrix

| ID | Requirement / gate | Classification | Wave B evidence / remaining blocker |
|---|---|---|---|
| D10-01 | Stack contracted/approved | BLOCKED | Dedicated Production-grade provider topology/tier still not approved/evidenced. |
| D10-02 | Domains / DNS / TLS | BLOCKED | Dedicated Production domain/DNS segregation remains absent. |
| D10-03 | Production secrets | OPEN_SOURCE_FEASIBLE | Source secret scan improved; provider-side Production secret inventory/segregation remains required. |
| D10-04 | DB restore drill | PASS | Existing Neon snapshot restore is finalized and authoritative. |
| D10-05 | Observed RPO/RTO recorded | OPEN_SOURCE_FEASIBLE | Observed restore control-plane upper bound recorded at 8s; fresh RPO marker drill blocked by snapshot quota and no automatic schedule is configured. |
| D10-06 | MFA for critical admin profiles | OPEN_SOURCE_FEASIBLE | Neon Auth config proves Better Auth + email/password/OAuth surface but does not provide launch-grade MFA proof for critical admin profiles. |
| D10-07 | RBAC matrix — 100% critical permissions | OPEN_SOURCE_FEASIBLE | Five `PUBLIC EXECUTE` grants were discovered. Corrective REVOKEs passed on isolated Neon branch and are versioned in `governance/sql/rbac-public-execute-hardening-wave-b.sql`; Production DB remains intentionally unchanged. |
| D10-08 | Tenant-isolation penetration tests | OPEN_SOURCE_FEASIBLE | Existing fail-closed E2E/RLS evidence is positive, but a complete launch-grade cross-tenant penetration suite remains open. |
| D10-09 | No secrets in repo/build/client JS | OPEN_SOURCE_FEASIBLE | High-confidence tracked-source secret scan passed; complete build/client bundle/history scan remains to close the full contract. |
| D10-10 | CSRF/session fixation/auth-origin review | OPEN_SOURCE_FEASIBLE | Auth-origin is fail-closed and Browser E2E is positive; explicit session-fixation/CSRF negative-test artifact remains open. |
| D10-11 | Rate limits: auth/admin/search/export | OPEN_SOURCE_FEASIBLE | Branch auth + A2 session limits are implemented and deterministic abuse/session-isolation tests PASS. Remaining blockers: distributed/shared limiter semantics and explicit search/export coverage when those launch surfaces exist. |
| D10-12 | R2 private object access tests | OPEN_SOURCE_FEASIBLE | No provider-side private-object negative-test readback yet. |
| D10-13 | Audit mutation prevention | OPEN_SOURCE_FEASIBLE | Immutable-audit mutation test remains open. |
| D10-14 | Dependency/SCA + secret scanning | OPEN_SOURCE_FEASIBLE | Production dependency SCA PASS and source secret scan PASS in Wave B CI. Reproducible lockfile/history/build-output coverage remains incomplete, so no full PASS is asserted. |
| D10-15 | Security headers / CSP | OPEN_SOURCE_FEASIBLE | CSP, X-Content-Type-Options, X-Frame-Options and Referrer-Policy are implemented and runtime-readback PASS in production-equivalent CI; branch is unpromoted, so current Production is not credited with the new contract. |
| D10-16 | Incident runbook + on-call route | OPEN_SOURCE_FEASIBLE | Runbook, severity routing and role-based escalation are materialized. Named rotation/contact roster and provider paging/test-fire remain open. |
| D10-17 | Production canary/SLO contract | PASS | Existing exact Production SHA canary remains PASS. |
| D10-18 | PR/production-equivalent Browser E2E | PASS | PRC production-equivalent browser gate remains PASS; Wave B security workflow also completed successfully. |
| D10-19 | Real Production Browser E2E | PASS | Exact current Production SHA `cc53fd...` has controlled real-browser PASS from Wave A readback. |
| D10-20 | Exact Production commit readback | PASS | Production identity remains `cc53fd...`. |
| D10-21 | Rollback target preserved | PASS | Prior Production deployments remain available as rollback candidates. |
| D10-22 | Admin p95 <= 800 ms staging scenario | OPEN_SOURCE_FEASIBLE | Dedicated Admin staging performance scenario still not executed. |
| D10-23 | Customer-safe/read-model p95 <= 500 ms when applicable | OPEN_SOURCE_FEASIBLE | Customer Plane performance gate remains unmaterialized. |
| D10-24 | Search p95 <= 800 ms | OPEN_SOURCE_FEASIBLE | Dedicated search benchmark remains open. |
| D10-25 | No material N+1 + mandatory pagination | OPEN_SOURCE_FEASIBLE | Query/pagination review remains open. |
| D10-26 | Load-test baseline before external beta | OPEN_SOURCE_FEASIBLE | Launch-grade load baseline remains open. |
| D10-27 | Minimum observability dashboards | OPEN_SOURCE_FEASIBLE | Canary/health contracts exist; complete dashboard coverage across official domains remains open. |
| D10-28 | Incident traceability by deployment + correlation_id + tenant/cohort | OPEN_SOURCE_FEASIBLE | Required trace fields are now defined in runbook; synthetic end-to-end incident trace has not yet been test-fired. |
| D10-29 | Sentry alerts | OPEN_SOURCE_FEASIBLE | Provider-side alert-policy evidence/test-fire remains open. |
| D10-30 | PostHog privacy settings | OPEN_SOURCE_FEASIBLE | Provider-side Production privacy configuration remains open. |
| D10-31 | Support escalation | OPEN_SOURCE_FEASIBLE | Role-based provider escalation is documented; tested launch support route remains open. |
| D10-32 | M0/M1/M2 status adequate to launch scope | BLOCKED | Launch-scope acceptance reconciliation remains missing. |
| D10-33 | Audit trail verified | OPEN_SOURCE_FEASIBLE | Launch-grade audit-chain readback remains open. |
| D10-34 | SLO dashboards | OPEN_SOURCE_FEASIBLE | SLO contract and fail-closed canary exist; dashboard + paging/alert test-fire remains open. |
| D10-35 | Cost alerts / hard limits | BLOCKED | Approved Production spend controls remain missing. |
| D10-36 | Legal/privacy/terms readiness | BLOCKED | Launch authority evidence remains missing. |
| D10-37 | Stripe live webhook validated | BLOCKED | Separate DIS-20 Billing gate; explicitly untouched. |
| D10-38 | Email domain verified | OPEN_SOURCE_FEASIBLE | Production SPF/DKIM/DMARC readback remains open. |
| D10-39 | R2 private policies | OPEN_SOURCE_FEASIBLE | Provider-side policy/access tests remain open. |
| D10-40 | Production DB/project segregation | BLOCKED | Dedicated Production Neon project remains absent. |
| D10-41 | Dedicated Production-grade Vercel topology | BLOCKED | Dedicated Production-grade Vercel topology remains absent. |
| D10-42 | Decision API governance | BLOCKED | Separate DIS-19 gate; explicitly untouched. |
| D10-43 | Deferred infrastructure scope per authority | SCOPE_EXCLUDED_BY_AUTHORITY | Microservices/Kubernetes/dedicated search cluster/enterprise warehouse/dedicated SIEM/multi-region active-active/full CRM automation/separate policy engine/mandatory Terraform/autonomous admin mutations remain authority-excluded. |

## Classification totals after Wave B

- `PASS`: **6 / 43**
- `OPEN_SOURCE_FEASIBLE`: **27 / 43**
- `BLOCKED`: **9 / 43**
- `SCOPE_EXCLUDED_BY_AUTHORITY`: **1 / 43**

No top-level D10 item was promoted to PASS solely from branch evidence. Wave B instead reduced the distance/uncertainty inside high-unlock source-feasible items without weakening the Production gate.

## High-unlock distance after Wave B

| Gate | Distance after Wave B |
|---|---|
| D10-05 RPO/RTO | RTO evidence recorded; one fresh RPO/PITR evidence blocker remains, currently constrained by snapshot quota/schedule. |
| D10-06 MFA | Unchanged: launch-grade critical-admin MFA proof required. |
| D10-07 RBAC | Corrective SQL validated on isolated branch; one authorized Production DB application + post-apply deny/allow readback remains. |
| D10-11 Rate limits | Auth/A2 branch controls + abuse/session tests PASS; distributed/shared enforcement and search/export scope remain. |
| D10-14 SCA/secrets | CI SCA + tracked-source scan PASS; reproducible lock/history/build-client coverage remains. |
| D10-15 Headers/CSP | Source + production-equivalent runtime PASS; one authorized Production promotion/readback remains. |
| D10-16 Incident/on-call | Runbook/severity/role routing materialized; named roster + paging/test-fire remain. |
| D10-34 SLO dashboards/alerts | SLO contract exists; dashboard/paging test-fire remains. |

## Separate gate ledger

| Gate | Classification | Wave B rule |
|---|---|---|
| DIS-19 — Decision API | BLOCKED | Not touched, not inferred, not promoted. |
| DIS-20 — Billing | BLOCKED | Not touched, not inferred, not promoted. |

## Distance to `LIVE_PRODUCTION_VALIDATED`

The D10 checklist has **36 unresolved mandatory items** (`27 OPEN_SOURCE_FEASIBLE + 9 BLOCKED`) plus the two explicitly separate blocked gates where applicable. Wave B materially narrowed seven high-unlock items, but did not authorize the Production-side actions required to convert branch evidence into launch PASS.

**Promotion Decision: `HOLD_BLOCKERS_OPEN / NO_PROMOTION`.**

PR #3 must remain draft/unmerged. Production must remain on `cc53fd...`. Recalculate again only after the next readback; never infer Production PASS from Preview or isolated-branch evidence.
