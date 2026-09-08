# DIS-19 External Decision API Closure Gate

Status: `IN_PROGRESS / FAIL_CLOSED`

Pre-policy immutable baseline: `05ae0d16d7c5889676d516fa41bea171b2c3a939`.
Current successor candidate: `69b0b3b52589c5f90706d850a9f9b33c6cee9056`.
Exact-head Vercel Preview: `dpl_69cYreecZZ9ocfdZS1aZFhS6B3Rh = READY`.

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

## Proven on successor candidate

- CI source readback guard: PASS;
- Next.js build: PASS;
- Vercel build: PASS; route `/api/dis19-gateway/[...segments]` compiled;
- exact successor SHA → Vercel deployment binding: PASS;
- Preview READY: PASS;
- independent PRC production-equivalent browser E2E + 10-sample canary: PASS;
- Neon isolated policy boundary: 60th allowed/61st denied; 12th burst allowed/13th denied; 4th in-flight allowed/5th denied; subject isolation PASS;
- Neon development wrapper readback: PASS;
- authenticated callers can only execute wrappers that derive subject identity from `auth.user_id()`; caller-supplied `subject_hash` overloads are owner-only.

## Still required before DIS-19 PASS

- execute the DIS-19 functional external E2E against the exact READY Preview with real authenticated sessions;
- execute the positive/negative HTTP limiter E2E against that same Preview, including aggregate counting, subject isolation, OPTIONS no-charge, 429 + Retry-After, and in-flight denial;
- measure and pass the canonical `PRC-W1-OPS-SLO-v1` on those external requests: availability >=99.5%, error rate <=1.0%, p95 <=1500ms, sample floor >=10;
- final exact-head readback.

`DIS-19 PASS` is forbidden until every remaining exit requirement above is evidenced and read back. The connected GitHub tool does not expose `workflow_dispatch`, and the protected Vercel Preview requires an authenticated browser/share-cookie flow; therefore these external authenticated harnesses have not been falsely inferred from build/Preview evidence.

Non-scope invariants:

- `DIS-20 = UNCHANGED`;
- `A3 = NOT_STARTED`;
- `Control Plane = NOT PROMOTED`;
- no automatic merge or Production promotion.
