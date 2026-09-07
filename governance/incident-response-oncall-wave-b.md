# Incident Response + On-Call Contract — Governance Wave B

**Scope:** Control Plane pilot governance only.  
**State:** branch evidence; no Production mutation authorized.  
**Separate gates:** DIS-19 Decision API and DIS-20 Billing are explicitly out of scope.

## Severity model

| Severity | Trigger | Acknowledge target | Required action |
|---|---|---:|---|
| SEV-1 | auth unavailable, cross-tenant access, material data integrity loss, confirmed secret exposure | 15 min | freeze promotion, preserve evidence, rollback/contain, open incident record |
| SEV-2 | SLO breach, elevated error rate, degraded auth/session, failed restore control | 30 min | contain, identify deployment/commit, mitigate, schedule follow-up |
| SEV-3 | non-critical regression or warning without user-impacting outage | 1 business day | triage and track to closure |

## On-call route

1. **Primary role:** Control Plane Operator / repository maintainer on duty.
2. **Escalation role:** Governance Owner for promotion decisions.
3. **Provider escalation:** Vercel/Neon provider support path when the incident is provider-originated.
4. **Security escalation:** any suspected credential, tenant-isolation or auth-origin issue is automatically at least SEV-1 and blocks promotion.

The route is role-based rather than person-based so it remains valid across staffing changes. A named rotation/contact roster is still required before external Production launch.

## Mandatory incident record

Every SEV-1/SEV-2 record must contain:

- UTC opened_at / acknowledged_at / mitigated_at / resolved_at;
- severity and customer-impact statement;
- `deployment_id` and `commit_sha` where available;
- `correlation_id` for synthetic/runtime evidence where available;
- tenant scope (`SYSTEM` for non-tenant synthetic checks, otherwise tenant id); 
- cohort/source (`OPS_CANARY`, `AUTH`, `A2_SESSION`, etc.);
- detection source and threshold breached;
- containment/rollback action;
- evidence links/artifact ids;
- root cause or `UNKNOWN_PENDING`;
- follow-up owner role and due date.

## SLO-triggered handling

The PRC canary contract is fail-closed. `CANARY_SLO_BREACH`, availability below 99.5%, error rate above 1%, or p95 above 1500 ms creates at least SEV-2. Auth-origin, session-integrity, cross-tenant or secret-exposure failures escalate to SEV-1 regardless of canary availability.

## Promotion interlock

Any open SEV-1, unresolved material SEV-2, missing rollback target, or failed real-browser auth gate sets Promotion Decision to `HOLD_BLOCKERS_OPEN`. This runbook does not authorize deployment, merge, rollback, credential rotation or provider mutation by itself.

## Wave B readback

- Runbook: materialized.
- Severity routing: materialized.
- Role-based on-call route: materialized.
- Named human rotation/contact roster: not yet evidenced.
- Provider-side paging/test-fire: not yet evidenced.

Therefore D10 incident/on-call can advance materially, but Production paging/roster evidence remains source-feasible before launch.
