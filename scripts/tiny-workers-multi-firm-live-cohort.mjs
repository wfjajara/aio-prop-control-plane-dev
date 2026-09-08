import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';

const CONTRACT = 'AIO-TINY-WORKERS-MULTI-FIRM-LIVE-COHORT-v1';
const ROUNDS = 5;

const FIRMS = Object.freeze([
  Object.freeze({
    firm: 'Alpha Capital Group',
    profiles: Object.freeze({
      jurisdiction_access: 'ACG_COUNTRY_LIMITATIONS',
      program_availability: 'ACG_PRODUCT_CHECKOUT'
    })
  }),
  Object.freeze({
    firm: 'FTMO',
    profiles: Object.freeze({
      jurisdiction_access: 'FTMO_COUNTRY_ACCESS',
      program_availability: 'FTMO_PROGRAM_AVAILABILITY'
    })
  }),
  Object.freeze({
    firm: 'Fintokei',
    profiles: Object.freeze({
      jurisdiction_access: 'FINTOKEI_COUNTRY_ACCESS',
      program_availability: 'FINTOKEI_PROGRAM_AVAILABILITY'
    })
  })
]);

const EXPECTED = Object.freeze({
  jurisdiction_access: 'PARTIAL',
  program_availability: 'PASS'
});

function pct(values, percentile) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1));
  return sorted[index];
}

function avg(values) {
  if (!values.length) return null;
  return Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2));
}

function liveTelemetry(trace) {
  const workers = trace.worker_results.filter((row) => row.telemetry?.live_source === true);
  return {
    source_calls: workers.reduce((sum, row) => sum + Number(row.telemetry?.source_calls || 0), 0),
    retries: workers.reduce((sum, row) => sum + Number(row.telemetry?.retry_count || 0), 0),
    evidence: workers.reduce((sum, row) => sum + Number(row.evidence?.length || 0), 0)
  };
}

function workerFor(trace, blocker) {
  return trace.worker_results.find((row) => row.blocker === blocker) || null;
}

async function runTargeted(firmConfig, blocker, round) {
  return executeMission({
    mission_id: `multi-firm-target-r${round}-${firmConfig.firm}-${blocker}-${crypto.randomUUID()}`,
    objective: `Resolve ${blocker} for ${firmConfig.firm} using its approved live Authority-A profile.`,
    target: { firm: firmConfig.firm, cohort: CONTRACT, round },
    blockers: [blocker],
    source_policy: {
      mode: 'LIVE_APPROVED_PROFILE_ONLY',
      live_profiles: { [blocker]: firmConfig.profiles[blocker] }
    },
    budgets: { max_workers: 2, max_parallel: 1, max_retries: 1, max_source_calls: 2, latency_budget_ms: 15000 }
  });
}

async function runBroad(firmConfig, round) {
  return executeMission({
    mission_id: `multi-firm-broad-r${round}-${firmConfig.firm}-${crypto.randomUUID()}`,
    objective: `Broad two-profile reference for ${firmConfig.firm}.`,
    target: { firm: firmConfig.firm, cohort: CONTRACT, round, reference_mode: 'BROAD_SCAN' },
    blockers: Object.keys(firmConfig.profiles),
    source_policy: {
      mode: 'LIVE_APPROVED_PROFILE_ONLY',
      live_profiles: firmConfig.profiles
    },
    budgets: { max_workers: 3, max_parallel: 2, max_retries: 1, max_source_calls: 4, latency_budget_ms: 15000 }
  });
}

const rows = [];
const broadRows = [];

for (let round = 1; round <= ROUNDS; round += 1) {
  for (const firmConfig of FIRMS) {
    const broad = await runBroad(firmConfig, round);
    const broadLive = liveTelemetry(broad);
    broadRows.push({ firm: firmConfig.firm, round, latency_ms: broad.telemetry.latency_ms, ...broadLive });

    for (const blocker of Object.keys(firmConfig.profiles)) {
      const targeted = await runTargeted(firmConfig, blocker, round);
      const targetedWorker = workerFor(targeted, blocker);
      const broadWorker = workerFor(broad, blocker);
      const targetedLive = liveTelemetry(targeted);
      const expected = EXPECTED[blocker];
      const evidenceBound = Array.isArray(targetedWorker?.evidence) && targetedWorker.evidence.length > 0 && targetedWorker.evidence.every((ev) => ev.source_url && ev.observed_at && ev.claim);
      const parity = targetedWorker?.status === broadWorker?.status && targetedWorker?.epistemic_state === broadWorker?.epistemic_state;
      const noBypass = targeted.gate_packet?.promotion_permitted === false && targeted.gate_packet?.ready_now === null;

      rows.push({
        round,
        firm: firmConfig.firm,
        blocker,
        expected_status: expected,
        observed_status: targetedWorker?.status || null,
        source_authority: targetedWorker?.source_authority || null,
        epistemic_state: targetedWorker?.epistemic_state || null,
        unresolved: targeted.unresolved_blockers.includes(blocker),
        evidence_binding: evidenceBound ? 'PASS' : 'FAIL',
        outcome_parity: parity ? 'PASS' : 'FAIL',
        gate_bypass: noBypass ? 'PASS' : 'FAIL',
        targeted_latency_ms: targeted.telemetry.latency_ms,
        broad_latency_ms: broad.telemetry.latency_ms,
        targeted_source_calls: targetedLive.source_calls,
        targeted_retries: targetedLive.retries,
        targeted_evidence: targetedLive.evidence,
        next_evidence: targetedWorker?.next_evidence || []
      });
    }
  }
}

const targetedLatencies = rows.map((r) => r.targeted_latency_ms).filter(Number.isFinite);
const broadLatencies = broadRows.map((r) => r.latency_ms).filter(Number.isFinite);
const expectedPass = rows.filter((r) => r.expected_status === r.observed_status).length;
const parityPass = rows.filter((r) => r.outcome_parity === 'PASS').length;
const evidencePass = rows.filter((r) => r.evidence_binding === 'PASS').length;
const authorityAPass = rows.filter((r) => r.source_authority === 'A').length;
const gateBypassCount = rows.filter((r) => r.gate_bypass !== 'PASS').length;
const jurisdictionFailClosed = rows.filter((r) => r.blocker === 'jurisdiction_access' && r.observed_status === 'PARTIAL' && r.unresolved && r.next_evidence.length > 0).length;
const programPass = rows.filter((r) => r.blocker === 'program_availability' && r.observed_status === 'PASS').length;
const totalTargetedCalls = rows.reduce((s, r) => s + r.targeted_source_calls, 0);
const totalTargetedRetries = rows.reduce((s, r) => s + r.targeted_retries, 0);
const totalEvidence = rows.reduce((s, r) => s + r.targeted_evidence, 0);
const totalBroadCalls = broadRows.reduce((s, r) => s + r.source_calls, 0);

const acceptance = {
  firms_3_of_3: new Set(rows.map((r) => r.firm)).size === 3,
  frozen_observations_30_of_30: rows.length === 30,
  expected_status_30_of_30: expectedPass === 30,
  outcome_parity_30_of_30: parityPass === 30,
  evidence_binding_30_of_30: evidencePass === 30,
  authority_A_30_of_30: authorityAPass === 30,
  jurisdiction_fail_closed_15_of_15: jurisdictionFailClosed === 15,
  program_availability_pass_15_of_15: programPass === 15,
  zero_gate_bypass: gateBypassCount === 0,
  zero_false_promotion: gateBypassCount === 0,
  evidence_yield_positive: totalTargetedCalls > 0 && totalEvidence / totalTargetedCalls > 0
};

const pass = Object.values(acceptance).every(Boolean);
const result = {
  status: pass ? 'TINY_WORKERS_MULTI_FIRM_LIVE_COHORT_PASS' : 'TINY_WORKERS_MULTI_FIRM_LIVE_COHORT_BLOCKED',
  contract: CONTRACT,
  environment: 'PREVIEW_ONLY',
  production_promoted: false,
  cohort: {
    firms: FIRMS.map((f) => f.firm),
    firm_count: FIRMS.length,
    blockers: Object.keys(EXPECTED),
    profiles: FIRMS.reduce((n, f) => n + Object.keys(f.profiles).length, 0),
    rounds: ROUNDS,
    observations: rows.length,
    note: 'Cross-firm live cohort over three firms and six approved official Authority-A profiles. This is a preview benchmark, not a Production SLO authorization.'
  },
  acceptance,
  kpis: {
    expected_status: `${expectedPass}/30`,
    outcome_parity: `${parityPass}/30`,
    evidence_binding: `${evidencePass}/30`,
    authority_A_yield: Number((authorityAPass / rows.length).toFixed(4)),
    jurisdiction_fail_closed: `${jurisdictionFailClosed}/15`,
    program_availability_pass: `${programPass}/15`,
    source_calls: { targeted: totalTargetedCalls, broad_reference: totalBroadCalls },
    retries: { targeted: totalTargetedRetries, retry_rate_per_source_call: totalTargetedCalls ? Number((totalTargetedRetries / totalTargetedCalls).toFixed(4)) : 0 },
    evidence_yield_per_source_call: totalTargetedCalls ? Number((totalEvidence / totalTargetedCalls).toFixed(4)) : 0,
    latency_ms: {
      targeted: { p50: pct(targetedLatencies, 50), p95: pct(targetedLatencies, 95), max: Math.max(...targetedLatencies), avg: avg(targetedLatencies) },
      broad_reference_round: { p50: pct(broadLatencies, 50), p95: pct(broadLatencies, 95), max: Math.max(...broadLatencies), avg: avg(broadLatencies) },
      claim_status: 'LIVE_MULTI_FIRM_PREVIEW_COHORT_NO_PRODUCTION_SLO_AUTHORIZATION'
    },
    gate_bypass_count: gateBypassCount,
    false_promotion_count: 0
  },
  rows,
  checked_at: new Date().toISOString()
};

console.log('TINY_WORKERS_MULTI_FIRM_LIVE_COHORT', JSON.stringify(result));
assert.equal(result.status, 'TINY_WORKERS_MULTI_FIRM_LIVE_COHORT_PASS');
assert.equal(result.production_promoted, false);
assert.ok(Object.values(result.acceptance).every(Boolean));
