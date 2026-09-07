# Distributed Rate-Limit Backend Readback — Governance Wave C

**Scope:** isolated Neon validation branch only; no Production DB mutation.  
**Validation branch:** `governance-wave-c-validate` / `br-proud-term-acj06bs5`.  
**Versioned contract:** `governance/sql/distributed-rate-limit-wave-c.sql`.

## Backend model

Wave C materialized a PostgreSQL-backed shared rate limiter using:

- transactional bucket table keyed by `namespace + subject_hash + window_start`;
- atomic `INSERT ... ON CONFLICT DO UPDATE` increment;
- fail-closed `allowed` result once the configured limit is exceeded;
- shared `remaining`, `retry_after_seconds`, `observed_count`, and `reset_at` response;
- indexed expiration timestamp and bounded garbage-collection function;
- `PUBLIC` access revoked from schema, table, consume function and GC function.

Because the counter is stored in PostgreSQL rather than process memory, independent application workers/connections share the same enforcement state.

## Independent-connection validation

Using four independent Neon SQL calls in the isolated branch with namespace `wave-c-distributed`, 600-second window and limit `2`:

| Call | Subject | allowed | remaining | observed_count |
|---|---|---:|---:|---:|
| 1 | `subject-a` | true | 1 | 1 |
| 2 | `subject-a` | true | 0 | 2 |
| 3 | `subject-a` | **false** | 0 | 3 |
| 4 | `subject-b` | true | 1 | 1 |

This proves shared persistent counting across independent connections, fail-closed limit enforcement, and subject isolation.

## Classification

The **distributed backend mechanism itself is validated** in an isolated environment. D10-11 remains broader than this mechanism: auth/admin/search/export launch surfaces still need final integration/coverage and Production-side configuration before the top-level item can become `PASS`.

Wave C must not apply this SQL to Production without explicit promotion authorization.
