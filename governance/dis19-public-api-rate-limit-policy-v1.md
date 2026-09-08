# DIS-19 Public API Rate-Limit Policy v1

State: `APPROVED_NUMERIC_POLICY / IMPLEMENTATION_AUTHORIZED`

Governance approval:
- `APR-20260907-DIS19-RL-V1-001`
- `EVT-20260907-DIS19-RL-V1-APPROVAL-001`
- Central Operacional readback: `VERIFIED_MATCH`

Approved policy:
- scope: aggregate authenticated subject across all eleven public `/v1` endpoints;
- sustained quota: `60 requests / 60 seconds`;
- burst quota: `12 requests / 10 seconds`;
- concurrency: maximum `4 in-flight`;
- quota must not multiply by endpoint;
- excess: `429` with `Retry-After`;
- shared limiter unavailable before admission: `503`, fail-closed;
- `OPTIONS`: no quota consumption.

Implementation architecture:
1. Vercel/Next.js gateway authenticates the request.
2. Gateway calls `api_a2.dis19_rate_limit_acquire(p_lease_id)` through the authenticated Neon Data API.
3. PostgreSQL derives the subject from `auth.user_id()` and hashes it with SHA-256; callers cannot submit a bucket identity.
4. A shared PostgreSQL fixed-window counter enforces the minute and burst windows.
5. A shared lease table plus advisory lock enforces four concurrent in-flight requests.
6. After the frozen handler returns, the gateway calls `api_a2.dis19_rate_limit_release(p_lease_id)`.
7. A 30-second lease expiry is the crash/release-failure safety bound.

Evidence basis for the conservative initial quota:
- Wave D/F load: `400/400`, `0%` error, p95 `447.34 ms`;
- three consecutive Wave E load runs: p95 `361.29 / 371.42 / 390.52 ms`, all `400/400`, `0%` error;
- canonical platform SLO `PRC-W1-OPS-SLO-v1`: p95 <=1500 ms, error <=1%, availability >=99.5%;
- the `400 requests / concurrency 20` workload remains a load-test contract and is not reclassified as a public quota.

Validation already completed before successor-head publication:
- isolated Neon branch `br-spring-meadow-ac17mfid`;
- first 12 burst calls allowed; 13th denied `BURST_LIMIT_EXCEEDED`;
- four leases allowed; fifth denied `INFLIGHT_LIMIT_EXCEEDED`;
- separate subject started with fresh quota;
- minute test asserted calls 1..60 allowed and 61 denied;
- only the `auth.user_id()`-derived one-argument wrappers are executable by `authenticated`;
- development branch readback proved acquire/release operational after the same idempotent schema was materialized.

This approval and implementation do not constitute `DIS-19 PASS`, do not alter DIS-20, do not start A3, do not merge the PR, and do not promote Control Plane.
