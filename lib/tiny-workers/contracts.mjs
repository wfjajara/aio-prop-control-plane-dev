export const CONTRACT_VERSION = 'AIO-TINY-WORKERS-MVP-v1';

export const WORKER_STATUS = Object.freeze({
  PASS: 'PASS',
  PARTIAL: 'PARTIAL',
  FAIL: 'FAIL',
  UNKNOWN: 'UNKNOWN'
});

export const EPISTEMIC_STATE = Object.freeze({
  CONFIRMED: 'CONFIRMED',
  SUPPORTED: 'SUPPORTED',
  PARTIAL: 'PARTIAL',
  CONFLICTED: 'CONFLICTED',
  UNKNOWN: 'UNKNOWN',
  STALE: 'STALE',
  NOT_APPLICABLE: 'NOT_APPLICABLE'
});

export const AUTHORITY = Object.freeze({
  A: 'A',
  B: 'B',
  C: 'C',
  UNKNOWN: 'UNKNOWN'
});

export const DEFAULT_BUDGETS = Object.freeze({
  max_workers: 8,
  max_parallel: 4,
  max_retries: 1,
  max_source_calls: 16,
  latency_budget_ms: 30000
});

export function normalizeBudgets(input = {}) {
  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.trunc(n)));
  };

  return Object.freeze({
    max_workers: clamp(input.max_workers, 1, 8, DEFAULT_BUDGETS.max_workers),
    max_parallel: clamp(input.max_parallel, 1, 4, DEFAULT_BUDGETS.max_parallel),
    max_retries: clamp(input.max_retries, 0, 1, DEFAULT_BUDGETS.max_retries),
    max_source_calls: clamp(input.max_source_calls, 1, 32, DEFAULT_BUDGETS.max_source_calls),
    latency_budget_ms: clamp(input.latency_budget_ms, 1000, 60000, DEFAULT_BUDGETS.latency_budget_ms)
  });
}

export function createMissionEnvelope(input = {}) {
  const blockers = Array.isArray(input.blockers)
    ? [...new Set(input.blockers.filter(Boolean).map(String))]
    : [];

  return Object.freeze({
    contract: CONTRACT_VERSION,
    mission_id: input.mission_id || crypto.randomUUID(),
    objective: String(input.objective || 'Resolve declared blockers with minimum necessary work.'),
    target: input.target && typeof input.target === 'object' ? input.target : {},
    blockers,
    known_facts: input.known_facts && typeof input.known_facts === 'object' ? input.known_facts : {},
    source_policy: input.source_policy && typeof input.source_policy === 'object' ? input.source_policy : {},
    freshness_requirement: input.freshness_requirement && typeof input.freshness_requirement === 'object'
      ? input.freshness_requirement
      : {},
    budgets: normalizeBudgets(input.budgets),
    authority_policy: 'ORCHESTRATOR_ONLY',
    gate_policy: 'NO_BYPASS',
    created_at: new Date().toISOString()
  });
}

export function assertWorkerOutput(output) {
  if (!output || typeof output !== 'object') throw new Error('WORKER_OUTPUT_MISSING');
  if (!Object.values(WORKER_STATUS).includes(output.status)) throw new Error('WORKER_STATUS_INVALID');
  if (!Object.values(EPISTEMIC_STATE).includes(output.epistemic_state)) throw new Error('EPISTEMIC_STATE_INVALID');
  if (!Array.isArray(output.evidence)) throw new Error('WORKER_EVIDENCE_INVALID');
  if (!Array.isArray(output.remaining_unknowns)) throw new Error('WORKER_UNKNOWNS_INVALID');
  if (!Array.isArray(output.next_evidence)) throw new Error('WORKER_NEXT_EVIDENCE_INVALID');
  if ('ready_now' in output || 'gate_decision' in output || 'promote' in output) {
    throw new Error('WORKER_AUTHORITY_BOUNDARY_VIOLATION');
  }
  return output;
}

export function canonicalGatePacket({ mission, worker_results, unresolved_blockers, evidence_validation, hard_stop }) {
  return Object.freeze({
    contract: CONTRACT_VERSION,
    mission_id: mission.mission_id,
    authority_boundary: 'CANONICAL_GATE_ENGINE_REQUIRED',
    promotion_permitted: false,
    ready_now: null,
    strict: 'NOT_EVALUATED_BY_TINY_WORKERS',
    availability: 'NOT_EVALUATED_BY_TINY_WORKERS',
    answer_readiness: 'NOT_EVALUATED_BY_TINY_WORKERS',
    decision_readiness: 'NOT_EVALUATED_BY_TINY_WORKERS',
    hard_stop: Boolean(hard_stop),
    unresolved_blockers,
    evidence_validation: evidence_validation?.status || 'UNKNOWN',
    worker_statuses: worker_results.map((row) => ({
      worker_id: row.worker_id,
      status: row.status,
      epistemic_state: row.epistemic_state
    }))
  });
}
