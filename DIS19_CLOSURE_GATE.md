# DIS-19 External Decision API Closure Gate

Status: `IN_PROGRESS / FAIL_CLOSED`

Pre-policy immutable baseline: `05ae0d16d7c5889676d516fa41bea171b2c3a939`.

Scope remains frozen to the eleven public v1 endpoints implemented under `/v1`. The original handler is preserved; the approved shared rate-limit policy is enforced by a server-side gateway/rewrite in the successor head.

## Approved Public API Rate-Limit Policy v1

Approval: `APR-20260907-DIS19-RL-V1-001` / `EVT-20260907-DIS19-RL-V1-APPROVAL-001`.

- aggregate quota by authenticated subject across all eleven `/v1` endpoints;
- `60 requests / 60s`;
- burst `12 / 10s`;
- maximum `4 in-flight`;
- shared server-to-server enforcement through the Neon-backed RPC layer;
- quota multiplication by endpoint is prohibited;
- excess returns `429 + Retry-After`;
- limiter/identity backend unavailability returns `503` fail-closed before admission;
- `OPTIONS` does not consume quota;
- subject identity is derived by the database from `auth.user_id()` and persisted only as a SHA-256 bucket key;
- post-admission release failure uses the 30-second lease TTL fallback and therefore reduces capacity rather than permitting extra traffic.

## Exit requirements

All of the following must pass on the exact successor head:

- source readback and successful Next.js build;
- Draft PR only; no merge for Preview creation;
- Vercel Preview `READY` for the exact successor SHA;
- 11/11 external endpoint E2E with real auth;
- tenant isolation / RLS proof;
- provenance binding;
- `DIS19-VERSION-POLICY-v1` and `/v1` contract preservation;
- Availability S0 = 24h and Strict / Current Evidence hard-gate preservation;
- `UNKNOWN_IS_NOT_NEGATIVE`;
- baseline ranking order / no-silent-reranking;
- Passport remote append-only persistence and mutation denial;
- canonical `PRC-W1-OPS-SLO-v1`: availability >=99.5%, error rate <=1.0%, p95 <=1500ms, sample floor >=10;
- positive/negative rate-limit E2E proving aggregate counting, subject isolation, `OPTIONS` no-charge, burst denial with `429 + Retry-After`, in-flight denial, and caller inability to select `subject_hash`;
- exact Neon readback proving 60th allowed/61st denied, 12th allowed/13th burst-denied, 4th in-flight allowed/5th denied, authenticated-only wrappers, and shared persistent counting.

`DIS-19 PASS` is forbidden until every exit requirement above is evidenced and read back.

Non-scope invariants:

- `DIS-20 = UNCHANGED`;
- `A3 = NOT_STARTED`;
- `Control Plane = NOT PROMOTED`;
- no automatic merge or Production promotion.
