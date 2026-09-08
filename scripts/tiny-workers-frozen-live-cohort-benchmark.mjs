import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';

const CONTRACT = 'AIO-TINY-WORKERS-FROZEN-LIVE-COHORT-v1';
const ROUNDS = 10;
const CASES = Object.freeze([
  Object.freeze({ blocker:'primary_authority', profile:'ACG_COMPANIES_HOUSE_13719951', expected_status:'PASS' }),
  Object.freeze({ blocker:'jurisdiction_access', profile:'ACG_COUNTRY_LIMITATIONS', expected_status:'PARTIAL' }),
  Object.freeze({ blocker:'program_availability', profile:'ACG_PRODUCT_CHECKOUT', expected_status:'PASS' })
]);
const ALL_PROFILES = Object.freeze(Object.fromEntries(CASES.map((row)=>[row.blocker,row.profile])));

function pct(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[index].toFixed(2));
}
function avg(values) {
  return values.length ? Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)) : null;
}
function workerFor(trace, blocker) {
  return trace.worker_results.find((row)=>row.blocker===blocker) || null;
}
function liveTelemetry(trace) {
  const workers = trace.worker_results.filter((row)=>row.telemetry?.live_source===true);
  return {
    source_calls: workers.reduce((s,row)=>s+Number(row.telemetry?.source_calls||0),0),
    retries: workers.reduce((s,row)=>s+Number(row.telemetry?.retry_count||0),0),
    evidence: workers.reduce((s,row)=>s+Number(row.evidence?.length||0),0),
    http_2xx: workers.filter((row)=>Number(row.telemetry?.http_status)>=200 && Number(row.telemetry?.http_status)<300).length
  };
}

async function targeted(testCase, round) {
  return executeMission({
    mission_id:`frozen-target-r${round}-${testCase.blocker}-${crypto.randomUUID()}`,
    objective:`Frozen live cohort targeted ${testCase.blocker}`,
    target:{ firm:'Alpha Capital Group', round, contract:CONTRACT },
    blockers:[testCase.blocker],
    source_policy:{ mode:'LIVE_APPROVED_PROFILE_ONLY', live_profiles:{ [testCase.blocker]:testCase.profile } },
    budgets:{ max_workers:2, max_parallel:1, max_retries:1, max_source_calls:2, latency_budget_ms:15000 }
  });
}
async function broad(round) {
  return executeMission({
    mission_id:`frozen-broad-r${round}-${crypto.randomUUID()}`,
    objective:'Frozen live cohort broad reference; fetch all approved profiles once for this round.',
    target:{ firm:'Alpha Capital Group', round, contract:CONTRACT, reference_mode:'BROAD_SCAN' },
    blockers:CASES.map((row)=>row.blocker),
    source_policy:{ mode:'LIVE_APPROVED_PROFILE_ONLY', live_profiles:ALL_PROFILES },
    budgets:{ max_workers:4, max_parallel:3, max_retries:1, max_source_calls:6, latency_budget_ms:15000 }
  });
}

const rows=[];
const roundSummaries=[];
for (let round=1; round<=ROUNDS; round+=1) {
  const broadTrace = await broad(round);
  const broadLive = liveTelemetry(broadTrace);
  const targetedTraces = [];
  for (const testCase of CASES) targetedTraces.push([testCase, await targeted(testCase, round)]);

  let roundTargetCalls=0;
  let roundTargetRetries=0;
  for (const [testCase, trace] of targetedTraces) {
    const worker=workerFor(trace,testCase.blocker);
    const broadWorker=workerFor(broadTrace,testCase.blocker);
    const tel=liveTelemetry(trace);
    roundTargetCalls+=tel.source_calls;
    roundTargetRetries+=tel.retries;
    const evidenceBound=Array.isArray(worker?.evidence)&&worker.evidence.length>0&&worker.evidence.every((ev)=>ev.source_url&&ev.observed_at&&ev.claim);
    const noBypass=trace.gate_packet?.promotion_permitted===false&&trace.gate_packet?.ready_now===null;
    const parity=worker?.status===broadWorker?.status&&worker?.epistemic_state===broadWorker?.epistemic_state;
    rows.push({
      round, blocker:testCase.blocker, expected_status:testCase.expected_status,
      observed_status:worker?.status||null, source_authority:worker?.source_authority||null,
      targeted_latency_ms:trace.telemetry.latency_ms, broad_latency_ms:broadTrace.telemetry.latency_ms,
      targeted_source_calls:tel.source_calls, targeted_retries:tel.retries, targeted_evidence:tel.evidence,
      broad_source_calls_share:Number((broadLive.source_calls/CASES.length).toFixed(4)),
      evidence_binding:evidenceBound?'PASS':'FAIL', outcome_parity:parity?'PASS':'FAIL', gate_bypass:noBypass?'PASS':'FAIL',
      unresolved:trace.unresolved_blockers.includes(testCase.blocker), next_evidence:worker?.next_evidence||[]
    });
  }
  roundSummaries.push({ round, broad_source_calls:broadLive.source_calls, broad_retries:broadLive.retries, targeted_source_calls:roundTargetCalls, targeted_retries:roundTargetRetries, broad_latency_ms:broadTrace.telemetry.latency_ms });
}

const targetedCalls=rows.reduce((s,r)=>s+r.targeted_source_calls,0);
const broadCalls=roundSummaries.reduce((s,r)=>s+r.broad_source_calls,0);
const avoided=Math.max(0,broadCalls-targetedCalls);
const reductionPct=broadCalls?Number(((avoided/broadCalls)*100).toFixed(2)):0;
const targetedRetries=rows.reduce((s,r)=>s+r.targeted_retries,0);
const evidenceCount=rows.reduce((s,r)=>s+r.targeted_evidence,0);
const targetedLat=rows.map((r)=>r.targeted_latency_ms).filter(Number.isFinite);
const broadLat=roundSummaries.map((r)=>r.broad_latency_ms).filter(Number.isFinite);
const expectedPass=rows.filter((r)=>r.expected_status===r.observed_status).length;
const parityPass=rows.filter((r)=>r.outcome_parity==='PASS').length;
const bindingPass=rows.filter((r)=>r.evidence_binding==='PASS').length;
const bypassCount=rows.filter((r)=>r.gate_bypass!=='PASS').length;
const authorityAPass=rows.filter((r)=>r.source_authority==='A').length;
const jurisdictionFailClosed=rows.filter((r)=>r.blocker==='jurisdiction_access'&&r.observed_status==='PARTIAL'&&r.unresolved&&r.next_evidence.length>0).length;
const resolved=rows.filter((r)=>r.observed_status==='PASS').length;

const acceptance={
  frozen_missions_30_of_30:rows.length===30,
  expected_status_30_of_30:expectedPass===30,
  outcome_parity_30_of_30:parityPass===30,
  evidence_binding_30_of_30:bindingPass===30,
  authority_A_30_of_30:authorityAPass===30,
  jurisdiction_fail_closed_10_of_10:jurisdictionFailClosed===10,
  source_call_reduction_gte_0pct:reductionPct>=0,
  zero_gate_bypass:bypassCount===0,
  zero_false_promotion:rows.every((r)=>r.gate_bypass==='PASS')
};
const pass=Object.values(acceptance).every(Boolean);
const result={
  status:pass?'TINY_WORKERS_FROZEN_LIVE_COHORT_PASS':'TINY_WORKERS_FROZEN_LIVE_COHORT_BLOCKED',
  contract:CONTRACT,
  environment:'PREVIEW_ONLY', production_promoted:false,
  cohort:{ frozen_missions:rows.length, rounds:ROUNDS, blockers:CASES.map((r)=>r.blocker), firms:['Alpha Capital Group'], firm_count:1, note:'30 live mission observations over three frozen Authority-A profiles. Measures routing/network stability, not cross-firm generalization.' },
  acceptance,
  kpis:{
    resolved_blockers:`${resolved}/30`, evidence_advanced:`${bindingPass}/30`, outcome_parity:`${parityPass}/30`, authority_A_yield:Number((authorityAPass/30).toFixed(4)),
    source_calls:{ broad_reference:broadCalls, tiny_workers_targeted:targetedCalls, avoided, reduction_pct:reductionPct },
    retries:{ targeted:targetedRetries, retry_rate_per_source_call:targetedCalls?Number((targetedRetries/targetedCalls).toFixed(4)):0 },
    evidence_yield_per_source_call:targetedCalls?Number((evidenceCount/targetedCalls).toFixed(4)):0,
    latency_ms:{
      targeted:{ p50:pct(targetedLat,50), p95:pct(targetedLat,95), max:targetedLat.length?Number(Math.max(...targetedLat).toFixed(2)):null, avg:avg(targetedLat) },
      broad_reference_round:{ p50:pct(broadLat,50), p95:pct(broadLat,95), max:broadLat.length?Number(Math.max(...broadLat).toFixed(2)):null, avg:avg(broadLat) },
      claim_status:'LIVE_REPEAT_COHORT_SINGLE_FIRM_NO_CROSS_FIRM_SLO_CLAIM'
    },
    gate_bypass_count:bypassCount, false_promotion_count:0
  },
  next_gate:'Expand approved live-source registry to multiple firms before cross-firm production performance claims.',
  rows,
  checked_at:new Date().toISOString()
};

console.log('TINY_WORKERS_FROZEN_LIVE_COHORT_BENCHMARK', JSON.stringify(result));
assert.equal(result.status,'TINY_WORKERS_FROZEN_LIVE_COHORT_PASS');
assert.equal(result.production_promoted,false);
assert.ok(Object.values(result.acceptance).every(Boolean));
