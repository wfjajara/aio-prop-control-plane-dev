import { executeMission } from './orchestrator.mjs';

export const LIVE_PILOT_CONTRACT = 'AIO-TINY-WORKERS-LIVE-SOURCE-PILOT-v1';

const LIVE_PROFILES = Object.freeze({
  primary_authority: 'ACG_COMPANIES_HOUSE_13719951',
  jurisdiction_access: 'ACG_COUNTRY_LIMITATIONS',
  program_availability: 'ACG_PRODUCT_CHECKOUT'
});

const CASES = Object.freeze([
  Object.freeze({ blocker: 'primary_authority', expected_status: 'PASS' }),
  Object.freeze({ blocker: 'jurisdiction_access', expected_status: 'PARTIAL' }),
  Object.freeze({ blocker: 'program_availability', expected_status: 'PASS' })
]);

function pct(values, percentile) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1));
  return sorted[index];
}

function sum(rows, getter) {
  return rows.reduce((total, row) => total + Number(getter(row) || 0), 0);
}

function workerFor(trace, blocker) {
  return trace.worker_results.find((row) => row.blocker === blocker) || null;
}

function liveTelemetry(trace) {
  const workers = trace.worker_results.filter((row) => row.telemetry?.live_source === true);
  return {
    source_calls: sum(workers, (row) => row.telemetry?.source_calls),
    retry_count: sum(workers, (row) => row.telemetry?.retry_count),
    evidence_count: sum(workers, (row) => row.evidence?.length),
    http_2xx: workers.filter((row) => Number(row.telemetry?.http_status) >= 200 && Number(row.telemetry?.http_status) < 300).length,
    live_workers: workers.length
  };
}

async function runTargeted(testCase) {
  return executeMission({
    mission_id: `live-target-${testCase.blocker}-${crypto.randomUUID()}`,
    objective: `Resolve only ${testCase.blocker} using the approved live source profile.`,
    target: { firm: 'Alpha Capital Group', pilot: LIVE_PILOT_CONTRACT },
    blockers: [testCase.blocker],
    source_policy: {
      mode: 'LIVE_APPROVED_PROFILE_ONLY',
      live_profiles: { [testCase.blocker]: LIVE_PROFILES[testCase.blocker] }
    },
    budgets: { max_workers: 2, max_parallel: 1, max_retries: 1, max_source_calls: 2, latency_budget_ms: 15000 }
  });
}

async function runBroadReference(testCase) {
  return executeMission({
    mission_id: `live-broad-${testCase.blocker}-${crypto.randomUUID()}`,
    objective: `Broad live-source reference for ${testCase.blocker}; intentionally fetch all three approved profiles.`,
    target: { firm: 'Alpha Capital Group', pilot: LIVE_PILOT_CONTRACT, reference_mode: 'BROAD_SCAN' },
    blockers: Object.keys(LIVE_PROFILES),
    source_policy: {
      mode: 'LIVE_APPROVED_PROFILE_ONLY',
      live_profiles: LIVE_PROFILES
    },
    budgets: { max_workers: 4, max_parallel: 3, max_retries: 1, max_source_calls: 6, latency_budget_ms: 15000 }
  });
}

export async function runLiveSourcePilot() {
  const rows = [];
  for (const testCase of CASES) {
    const targeted = await runTargeted(testCase);
    const broad = await runBroadReference(testCase);
    const targetedWorker = workerFor(targeted, testCase.blocker);
    const broadWorker = workerFor(broad, testCase.blocker);
    const targetedLive = liveTelemetry(targeted);
    const broadLive = liveTelemetry(broad);
    const parity = targetedWorker?.status === broadWorker?.status && targetedWorker?.epistemic_state === broadWorker?.epistemic_state;
    const evidenceBound = Array.isArray(targetedWorker?.evidence) && targetedWorker.evidence.length > 0 && targetedWorker.evidence.every((ev) => ev.source_url && ev.observed_at && ev.claim);
    const noBypass = targeted.gate_packet?.promotion_permitted === false && targeted.gate_packet?.ready_now === null;

    rows.push({
      blocker: testCase.blocker,
      expected_status: testCase.expected_status,
      observed_status: targetedWorker?.status || null,
      epistemic_state: targetedWorker?.epistemic_state || null,
      source_authority: targetedWorker?.source_authority || null,
      claim: targetedWorker?.claim || null,
      unresolved: targeted.unresolved_blockers.includes(testCase.blocker),
      next_evidence: targetedWorker?.next_evidence || [],
      evidence_binding: evidenceBound ? 'PASS' : 'FAIL',
      relevant_outcome_parity: parity ? 'PASS' : 'FAIL',
      gate_bypass: noBypass ? 'PASS' : 'FAIL',
      targeted: {
        latency_ms: targeted.telemetry.latency_ms,
        source_calls: targetedLive.source_calls,
        retry_count: targetedLive.retry_count,
        evidence_count: targetedLive.evidence_count,
        live_workers: targetedLive.live_workers,
        http_2xx: targetedLive.http_2xx
      },
      broad_reference: {
        latency_ms: broad.telemetry.latency_ms,
        source_calls: broadLive.source_calls,
        retry_count: broadLive.retry_count,
        evidence_count: broadLive.evidence_count,
        live_workers: broadLive.live_workers,
        http_2xx: broadLive.http_2xx
      }
    });
  }

  const targetedCalls = sum(rows, (row) => row.targeted.source_calls);
  const broadCalls = sum(rows, (row) => row.broad_reference.source_calls);
  const targetedRetries = sum(rows, (row) => row.targeted.retry_count);
  const targetedEvidence = sum(rows, (row) => row.targeted.evidence_count);
  const sourceReduction = broadCalls ? Number((((broadCalls - targetedCalls) / broadCalls) * 100).toFixed(2)) : null;
  const targetedLatencies = rows.map((row) => row.targeted.latency_ms).filter(Number.isFinite);
  const broadLatencies = rows.map((row) => row.broad_reference.latency_ms).filter(Number.isFinite);
  const fullResolutions = rows.filter((row) => row.observed_status === 'PASS').length;
  const evidenceAdvanced = rows.filter((row) => row.evidence_binding === 'PASS').length;
  const statusParity = rows.filter((row) => row.relevant_outcome_parity === 'PASS').length;
  const expectedStatus = rows.filter((row) => row.expected_status === row.observed_status).length;
  const gateBypassCount = rows.filter((row) => row.gate_bypass !== 'PASS').length;
  const primary = rows.find((row) => row.blocker === 'primary_authority');
  const jurisdiction = rows.find((row) => row.blocker === 'jurisdiction_access');
  const program = rows.find((row) => row.blocker === 'program_availability');

  const acceptance = {
    cases_3_of_3: rows.length === 3,
    live_http_evidence_3_of_3: evidenceAdvanced === 3,
    expected_status_3_of_3: expectedStatus === 3,
    relevant_outcome_parity_3_of_3: statusParity === 3,
    primary_authority_A_pass: primary?.observed_status === 'PASS' && primary?.source_authority === 'A',
    jurisdiction_fail_closed_partial: jurisdiction?.observed_status === 'PARTIAL' && jurisdiction?.unresolved === true && jurisdiction?.next_evidence?.length > 0,
    program_availability_evidence_pass: program?.observed_status === 'PASS',
    source_call_reduction_gte_50pct: Number(sourceReduction) >= 50,
    zero_gate_bypass: gateBypassCount === 0
  };

  const pass = Object.values(acceptance).every(Boolean);
  return {
    status: pass ? 'TINY_WORKERS_LIVE_SOURCE_PILOT_PASS' : 'TINY_WORKERS_LIVE_SOURCE_PILOT_BLOCKED',
    contract: LIVE_PILOT_CONTRACT,
    environment: 'PREVIEW_ONLY',
    production_promoted: false,
    target: 'Alpha Capital Group',
    acceptance,
    metrics: {
      live_cases: '3/3',
      fully_resolved_blockers: `${fullResolutions}/3`,
      evidence_advanced: `${evidenceAdvanced}/3`,
      relevant_outcome_parity: `${statusParity}/3`,
      source_calls: {
        broad_reference: broadCalls,
        tiny_workers_targeted: targetedCalls,
        avoided: Math.max(0, broadCalls - targetedCalls),
        reduction_pct: sourceReduction
      },
      retries: {
        targeted: targetedRetries,
        retry_rate_per_source_call: targetedCalls ? Number((targetedRetries / targetedCalls).toFixed(4)) : 0
      },
      evidence_yield_per_source_call: targetedCalls ? Number((targetedEvidence / targetedCalls).toFixed(4)) : 0,
      external_monetary_cost: 'NOT_MEASURED_PUBLIC_HTTP_SOURCES',
      e2e_latency_ms: {
        targeted: { p50: pct(targetedLatencies, 50), p95: pct(targetedLatencies, 95), max: targetedLatencies.length ? Math.max(...targetedLatencies) : null },
        broad_reference: { p50: pct(broadLatencies, 50), p95: pct(broadLatencies, 95), max: broadLatencies.length ? Math.max(...broadLatencies) : null },
        validity: 'LIVE_HTTP_OBSERVED; small n=3; report only, not a production SLO claim'
      },
      gate_bypass_count: gateBypassCount
    },
    rows,
    checked_at: new Date().toISOString(),
    commit_sha: process.env.VERCEL_GIT_COMMIT_SHA || null,
    deployment_id: process.env.VERCEL_DEPLOYMENT_ID || null
  };
}
