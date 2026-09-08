import assert from 'node:assert/strict';
import { runLiveSourcePilot } from '../lib/tiny-workers/live-pilot.mjs';

const result = await runLiveSourcePilot();

console.log('TINY_WORKERS_LIVE_SOURCE_PILOT_DIAGNOSTIC', JSON.stringify({
  status: result.status,
  acceptance: result.acceptance,
  metrics: result.metrics,
  rows: result.rows.map((row) => ({
    blocker: row.blocker,
    expected_status: row.expected_status,
    observed_status: row.observed_status,
    source_authority: row.source_authority,
    unresolved: row.unresolved,
    evidence_binding: row.evidence_binding,
    relevant_outcome_parity: row.relevant_outcome_parity,
    targeted: row.targeted,
    broad_reference: row.broad_reference,
    next_evidence: row.next_evidence
  }))
}));

assert.equal(result.status, 'TINY_WORKERS_LIVE_SOURCE_PILOT_PASS');
assert.equal(result.production_promoted, false);
assert.equal(result.acceptance.cases_3_of_3, true);
assert.equal(result.acceptance.live_http_evidence_3_of_3, true);
assert.equal(result.acceptance.expected_status_3_of_3, true);
assert.equal(result.acceptance.relevant_outcome_parity_3_of_3, true);
assert.equal(result.acceptance.primary_authority_A_pass, true);
assert.equal(result.acceptance.jurisdiction_fail_closed_partial, true);
assert.equal(result.acceptance.program_availability_evidence_pass, true);
assert.equal(result.acceptance.source_call_reduction_gte_50pct, true);
assert.equal(result.acceptance.zero_gate_bypass, true);
assert.equal(result.metrics.gate_bypass_count, 0);

console.log('TINY_WORKERS_LIVE_SOURCE_PILOT_PASS', JSON.stringify({
  contract: result.contract,
  source_calls: result.metrics.source_calls,
  retries: result.metrics.retries,
  evidence_yield_per_source_call: result.metrics.evidence_yield_per_source_call,
  fully_resolved_blockers: result.metrics.fully_resolved_blockers,
  evidence_advanced: result.metrics.evidence_advanced,
  e2e_latency_ms: result.metrics.e2e_latency_ms,
  gate_bypass_count: result.metrics.gate_bypass_count,
  production_promoted: result.production_promoted
}));
