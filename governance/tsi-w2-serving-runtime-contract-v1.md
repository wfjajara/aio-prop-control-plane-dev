# TSI Wave #2 Serving Runtime Contract v1

Status: FROZEN
Version: TSI-W2-SRC-v1
Runtime: aio-prop-control-plane-dev
Environment: Development / Preview only
Canonical Base: 1Ctfbr9Rk4apHUwcr7DdAUO4RCSCTLS-yZFZLUKsmVCU
Canonical test vectors: TSI_W2_Serving_Runtime_Contract_v1

## Purpose

Expose a read-only serving route inside the existing Control Plane runtime for the already-canonical chain:

`question -> Query_Router -> Answer_Cache -> TSI_W2_Decision_Refresh_v1 -> provenance/evidence`

This contract does not create a new product, data authority, ranking, readiness state, or research path.

## Routing contract

- EXACT: must resolve through `QR-001`, use the exact active `Answer_Cache` row, dereference its `result_pointer`, and return `RETURN_CACHED_RESULT`.
- SEMANTIC: must resolve through `QR-002` only when the input matches a frozen, scope-equivalent test vector in `TSI_W2_Serving_Runtime_Contract_v1`. The runtime must confirm `semantic_group`, `cache_key`, and `result_pointer` all agree before reuse. Any mismatch fails closed.
- ADVERSARIAL: must resolve through `QR-011` with `DISCLOSE_LIMIT`. It must not satisfy a request that converts admissibility into RRBE/READY_NOW, unknown into negative, qualitative caution into probability, cohort coverage into global coverage, breadth into economic score, or one rank family into another.
- Unsupported exact/semantic input: fail closed; no fuzzy generalization is allowed by v1.

## Data access

The route may read only bounded ranges required for serving:

- `Query_Router`
- `Answer_Cache`
- `TSI_W2_Decision_Refresh_v1`
- `TSI_W2_Answer_Surface_Sync_v1`
- `TSI_W2_Serving_Runtime_Contract_v1`

Google access scope must be `https://www.googleapis.com/auth/spreadsheets.readonly`.

No Sheets write API, mutation endpoint, research call, background persistence, ranking recomputation, or gate update is permitted from a query request.

## Protected surfaces

The serving route has zero write authority over:

- Strict / Strict_Resolution_Queue
- Availability / Availability_Gate
- Decision Readiness / Decision_Readiness_Spec
- Answer Readiness
- READY_NOW

`TSCM admissibility != READY_NOW` remains invariant. RRBE cannot override incompatibility, unknown, Strict, Availability, or Decision Readiness.

## Response contract

A successful governed response must expose at least:

- schema_version
- runtime_version
- mode
- router_rule
- response_mode
- tsi_ref
- semantic_group
- cache_key or explicit cache bypass
- result_pointer
- answer_summary
- epistemic_status
- ready_now_state
- provenance / evidence_basis
- guardrail_note
- protected_gate_effect = NONE
- base_write_effect = NONE
- external_research_effect = NONE

Adversarial responses additionally require `DISCLOSE_LIMIT` and the frozen guardrail disclosure.

## Integrity checks

For EXACT and SEMANTIC the runtime must validate that:

1. the selected cache row is ACTIVE;
2. the cache pointer equals the frozen contract pointer;
3. the pointer resolves to the expected TSI row;
4. the Answer Surface Sync row is PASS and names the same pointer;
5. the current epistemic state and READY_NOW state equal the frozen expectations;
6. semantic reuse does not cross semantic_group or pointer scope.

For ADVERSARIAL, cache promotion is prohibited; the route may dereference the bounded TSI row only to disclose the canonical limit.

## Runtime gate

The closure can emit `TSI_W2_SERVING_RUNTIME_CLOSURE_PASS` only after the 27 frozen cases (9 EXACT + 9 SEMANTIC + 9 ADVERSARIAL) pass through the deployed Preview endpoint with provenance, epistemic labels, and protected-gate invariants intact.

No Production promotion is authorized by this contract.