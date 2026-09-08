# D10 Production Checklist Evidence Matrix — Governance Promotion Blocker Closure Wave E

**Repository:** `wfjajara/aio-prop-control-plane-dev`  
**Working branch:** `prc-wave1-slo-auth-ux-v1`  
**Draft PR:** `#3` — must remain `DRAFT / OPEN / NO MERGE`  
**Wave E tested exact head:** `a856139f20caa6301766153714af049dbd7ae618`  
**Production remains:** `cc53fd576bef0b7c0039723beea44840a2a924bf`  
**Governance state preserved:** `PILOT_GOVERNANCE / LIVE_PRODUCTION_VALIDATED`  
**Protected holds:** `D10-07 = HOLD_AUTHORITY_REQUIRED`; `D10-15 = HOLD_PRODUCTION_PROMOTION_REQUIRED`.

## Wave E readback

- `TENANT_BIND_FAILED / AUTH_REQUIRED` was narrowed and remediated in the isolated Neon validation environment only. No Production database mutation was performed.
- Auth issuer and Data API were pinned to the same previously proven isolated Wave C environment (`br-proud-term-acj06bs5`).
- Validation-only `preview_test_bind_tenant`, `preview_test_grant_read_only`, `audit_integrity_probe`, and `audit_search_probe` fixtures/probes were materialized in that isolated environment.
- First Wave E attempt failed at the read-only role fixture because `membership_id` was ambiguous in PL/pgSQL. The fixture was corrected with `ON CONFLICT ON CONSTRAINT membership_roles_pkey`.
- Workflow run `34174742294`, attempt 2, exact head `a856139f...`: exact-head checkout PASS, install PASS, Production-equivalent build PASS, isolated server PASS; authenticated bind/role/audit/admin/search flow advanced through the sequential gates and then failed closed at `LOAD_ERROR_RATE_GATE_FAILED`.
- Because the exact-head Wave E workflow did not complete PASS, no new top-level D10 gate is promoted in this freeze.
- Evidence artifact from attempt 2: id `10036913413`, digest `sha256:6879b4c11ae8014fdb4eced26858fefc9fd7fd977f772196eb66ecbc05c06f34`.
- This matrix-only freeze occurs after the tested code head. It does not reinterpret the failed workflow as a PASS and requires a fresh exact-head run after any subsequent code/runtime change before future promotion.

## Targeted gate status after Wave E

| ID | Classification | Wave E evidence / remaining blocker |
|---|---|---|
| D10-07 RBAC critical permissions | OPEN_SOURCE_FEASIBLE | `HOLD_AUTHORITY_REQUIRED`; Production REVOKEs remain unapplied by design. |
| D10-11 Rate limits auth/admin/search/export | OPEN_SOURCE_FEASIBLE | Shared PostgreSQL backend is validated in isolation, but launch routes still use process-local in-memory limiting. A secure server-to-server shared enforcement path for pre-auth/auth and remaining launch surfaces is not yet materialized. No unsafe anonymous database RPC is authorized. |
| D10-13 Audit mutation prevention | OPEN_SOURCE_FEASIBLE | Wave E progressed beyond auth/bind and audit-integrity assertions before the later load failure, but the execution contract requires exact-head workflow PASS before top-level PASS. Reconfirm in a fully green Wave E run. |
| D10-15 Security headers/CSP | OPEN_SOURCE_FEASIBLE | `HOLD_PRODUCTION_PROMOTION_REQUIRED`; unchanged. |
| D10-22 Admin p95 <= 800 ms | OPEN_SOURCE_FEASIBLE | Authenticated admin benchmark progressed past its threshold assertion before load failure, but no top-level PASS is emitted until a fully green exact-head run persists final metrics. |
| D10-24 Search p95 <= 800 ms | OPEN_SOURCE_FEASIBLE | Authenticated audit-search validation progressed, but the tested surface is explicitly a validation audit-search probe rather than the generic launch-search contract. |
| D10-26 Load-test baseline | OPEN_SOURCE_FEASIBLE | Active blocker: `LOAD_ERROR_RATE_GATE_FAILED` under 400 requests / concurrency 20. Failure distribution/status mix was not persisted by the current harness. Closure requires diagnostic instrumentation, unchanged load contract, root-cause remediation, then a fully green exact-head rerun. |

All other D10 classifications remain exactly as frozen in Wave D.

## Classification totals after Wave E freeze

- `PASS`: **12 / 43**
- `OPEN_SOURCE_FEASIBLE`: **21 / 43**
- `BLOCKED`: **9 / 43**
- `SCOPE_EXCLUDED_BY_AUTHORITY`: **1 / 43**

No additional PASS is emitted because the Wave E exact-head workflow is not green.

## Promotion decision

**`HOLD_BLOCKERS_OPEN / NO_PROMOTION`**

The original `TENANT_BIND_FAILED / AUTH_REQUIRED` blocker is no longer active. The active performance-lane blocker is `LOAD_ERROR_RATE_GATE_FAILED`; D10-11 separately requires secure shared launch-route enforcement. PR #3 remains Draft/Open/unmerged; Production, Production DB RBAC, DIS-19 and DIS-20 remain unchanged.
