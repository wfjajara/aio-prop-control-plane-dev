export const ADAPTIVE_EXECUTION_POLICY_VERSION = 'AIO-TW-ADAPTIVE-EXECUTION-POLICY-v1-canary';

const POLICY = Object.freeze({
  'Alpha Capital Group': Object.freeze({ max_parallel: 4, rationale: 'Stress cohort showed parallel=4 near the latency floor with lower concurrency than 7.' }),
  'FTMO': Object.freeze({ max_parallel: 7, rationale: 'Stress cohort showed the strongest sustained latency at parallel=7.' }),
  'Fintokei': Object.freeze({ max_parallel: 7, rationale: 'Stress cohort showed best average latency at parallel=7; retain p95 observation in canary.' })
});

export function selectExecutionPolicy({ firm, blocker_count = 1, risk_class = 'NORMAL' } = {}) {
  const boundedBlockers = Math.max(1, Math.min(7, Number(blocker_count) || 1));
  if (risk_class === 'HIGH') {
    return Object.freeze({
      version: ADAPTIVE_EXECUTION_POLICY_VERSION,
      mode: 'CANARY_FAIL_CLOSED',
      max_parallel: Math.min(2, boundedBlockers),
      source: 'risk_cap',
      rationale: 'High-risk missions are concurrency-capped during canary.'
    });
  }

  const learned = POLICY[firm];
  if (learned) {
    return Object.freeze({
      version: ADAPTIVE_EXECUTION_POLICY_VERSION,
      mode: 'CANARY_MEASURED_PROFILE',
      max_parallel: Math.min(learned.max_parallel, boundedBlockers),
      source: 'frozen_stress_profile',
      rationale: learned.rationale
    });
  }

  return Object.freeze({
    version: ADAPTIVE_EXECUTION_POLICY_VERSION,
    mode: 'CANARY_SAFE_FALLBACK',
    max_parallel: Math.min(3, boundedBlockers),
    source: 'fallback',
    rationale: 'Unknown firms use conservative parallelism until measured evidence exists.'
  });
}
