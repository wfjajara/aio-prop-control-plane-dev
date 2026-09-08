# DIS-19 External Decision API Closure Gate

Status: `IN_PROGRESS / FAIL_CLOSED`

Scope is frozen to the eleven public v1 endpoints implemented under `/v1`.

Exit requires all of the following on the exact candidate head:

- source readback after the Google OAuth JWT bearer grant correction;
- successful Next.js build;
- Draft PR only; no merge for preview creation;
- Vercel Preview `READY` for the exact candidate head;
- 11/11 external endpoint E2E with real auth;
- tenant isolation / RLS proof with two distinct subjects and tenants;
- provenance binding;
- `DIS19-VERSION-POLICY-v1` and `/v1` contract preservation;
- Availability S0 = 24h and Strict / Current Evidence hard-gate preservation;
- `UNKNOWN_IS_NOT_NEGATIVE` preservation;
- baseline ranking order / no-silent-reranking preservation;
- Passport remote append-only persistence and mutation denial;
- canonical SLO gate from `PRC-W1-OPS-SLO-v1`: availability >= 99.5%, error rate <= 1.0%, p95 <= 1500ms, sample floor >= 10;
- bounded rate limiting only if a previously approved numeric threshold is located and configured. No numeric threshold may be invented for this closure.

If the numeric rate-limit threshold remains unlocated, `DIS-19` remains HOLD even when the functional E2E and SLO gates pass.

Non-scope invariants:

- `DIS-20 = UNCHANGED`;
- `A3 = NOT_STARTED`;
- `Control Plane = NOT PROMOTED`;
- no automatic merge or Production promotion.
