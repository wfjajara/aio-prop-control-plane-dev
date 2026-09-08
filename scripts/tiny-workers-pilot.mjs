import assert from 'node:assert/strict';
import { runTinyWorkersPilot } from '../lib/tiny-workers/pilot.mjs';

const result = await runTinyWorkersPilot();

assert.equal(result.status, 'TINY_WORKERS_PILOT_PASS');
assert.equal(result.production_promoted, false);
assert.equal(result.dataset.case_count, 15);
assert.equal(result.dataset.eligible_for_tiny_workers_v1, 7);
assert.equal(result.dataset.intentionally_out_of_scope, 8);
assert.ok(Object.values(result.acceptance).every(Boolean));
assert.equal(result.metrics.gate_bypass_count, 0);
assert.equal(result.metrics.relevant_blockers_resolved.baseline, result.metrics.relevant_blockers_resolved.tiny_workers);
assert.ok(result.metrics.resolver_invocations.reduction_pct >= 50);
assert.ok(result.metrics.total_worker_invocations.reduction_pct >= 40);

console.log('TINY_WORKERS_PILOT_PASS', JSON.stringify({
  contract: result.contract,
  cases: result.dataset.case_count,
  eligible: result.dataset.eligible_for_tiny_workers_v1,
  out_of_scope: result.dataset.intentionally_out_of_scope,
  resolver_reduction_pct: result.metrics.resolver_invocations.reduction_pct,
  total_worker_reduction_pct: result.metrics.total_worker_invocations.reduction_pct,
  information_gain_efficiency_uplift: result.metrics.information_gain_efficiency.uplift_multiple,
  gate_bypass_count: result.metrics.gate_bypass_count,
  production_promoted: result.production_promoted
}));
