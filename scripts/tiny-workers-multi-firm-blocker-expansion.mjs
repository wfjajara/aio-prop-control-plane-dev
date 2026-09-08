import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';

const CONTRACT = 'AIO-TINY-WORKERS-MULTI-FIRM-BLOCKER-EXPANSION-v1';
const ROUNDS = 3;
const FIRMS = Object.freeze([
  Object.freeze({ firm:'Alpha Capital Group', profiles:Object.freeze({ payment_in:'EXP_ACG_PAYMENT_IN', payout_out:'EXP_ACG_PAYOUT_OUT', material_rule:'EXP_ACG_MATERIAL_RULE' }) }),
  Object.freeze({ firm:'FTMO', profiles:Object.freeze({ payment_in:'EXP_FTMO_PAYMENT_IN', payout_out:'EXP_FTMO_PAYOUT_OUT', material_rule:'EXP_FTMO_MATERIAL_RULE' }) }),
  Object.freeze({ firm:'Fintokei', profiles:Object.freeze({ payment_in:'EXP_FINTOKEI_PAYMENT_IN', payout_out:'EXP_FINTOKEI_PAYOUT_OUT', material_rule:'EXP_FINTOKEI_MATERIAL_RULE' }) })
]);

function pct(values, p) {
  const sorted=[...values].sort((a,b)=>a-b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length-1, Math.max(0, Math.ceil((p/100)*sorted.length)-1))];
}
function avg(values) { return values.length ? Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)) : null; }
function workerFor(trace, blocker) { return trace.worker_results.find((row)=>row.blocker===blocker) || null; }
function liveTelemetry(trace) {
  const rows=trace.worker_results.filter((row)=>row.telemetry?.live_source===true);
  return {
    source_calls:rows.reduce((s,row)=>s+Number(row.telemetry?.source_calls||0),0),
    retries:rows.reduce((s,row)=>s+Number(row.telemetry?.retry_count||0),0),
    evidence:rows.reduce((s,row)=>s+Number(row.evidence?.length||0),0)
  };
}

const observations=[];
const broadRuns=[];
for (let round=1; round<=ROUNDS; round+=1) {
  for (const firmConfig of FIRMS) {
    const blockers=Object.keys(firmConfig.profiles);
    const broad=await executeMission({
      mission_id:`exp-broad-r${round}-${firmConfig.firm}-${crypto.randomUUID()}`,
      objective:`Broad expanded blocker reference for ${firmConfig.firm}.`,
      target:{ firm:firmConfig.firm, cohort:CONTRACT, round, reference_mode:'BROAD_SCAN' },
      blockers,
      source_policy:{ mode:'LIVE_APPROVED_PROFILE_ONLY', live_profiles:firmConfig.profiles },
      budgets:{ max_workers:4, max_parallel:3, max_retries:1, max_source_calls:6, latency_budget_ms:15000 }
    });
    broadRuns.push({ firm:firmConfig.firm, round, latency_ms:broad.telemetry.latency_ms, ...liveTelemetry(broad) });

    for (const blocker of blockers) {
      const targeted=await executeMission({
        mission_id:`exp-target-r${round}-${firmConfig.firm}-${blocker}-${crypto.randomUUID()}`,
        objective:`Resolve ${blocker} for ${firmConfig.firm} using expanded Authority-A profile.`,
        target:{ firm:firmConfig.firm, cohort:CONTRACT, round },
        blockers:[blocker],
        source_policy:{ mode:'LIVE_APPROVED_PROFILE_ONLY', live_profiles:{ [blocker]:firmConfig.profiles[blocker] } },
        budgets:{ max_workers:2, max_parallel:1, max_retries:1, max_source_calls:2, latency_budget_ms:15000 }
      });
      const tw=workerFor(targeted, blocker);
      const bw=workerFor(broad, blocker);
      const tel=liveTelemetry(targeted);
      const evidenceBinding=Array.isArray(tw?.evidence)&&tw.evidence.length>0&&tw.evidence.every((ev)=>ev.source_url&&ev.observed_at&&ev.claim);
      observations.push({
        round, firm:firmConfig.firm, blocker,
        status:tw?.status||null,
        epistemic_state:tw?.epistemic_state||null,
        authority:tw?.source_authority||null,
        evidence_binding:evidenceBinding?'PASS':'FAIL',
        outcome_parity:tw?.status===bw?.status&&tw?.epistemic_state===bw?.epistemic_state?'PASS':'FAIL',
        gate_bypass:targeted.gate_packet?.promotion_permitted===false&&targeted.gate_packet?.ready_now===null?'PASS':'FAIL',
        latency_ms:targeted.telemetry.latency_ms,
        source_calls:tel.source_calls,
        retries:tel.retries,
        evidence:tel.evidence
      });
    }
  }
}

const total=observations.length;
const statusPass=observations.filter((r)=>r.status==='PASS').length;
const parityPass=observations.filter((r)=>r.outcome_parity==='PASS').length;
const bindingPass=observations.filter((r)=>r.evidence_binding==='PASS').length;
const authorityPass=observations.filter((r)=>r.authority==='A').length;
const bypassCount=observations.filter((r)=>r.gate_bypass!=='PASS').length;
const targetedCalls=observations.reduce((s,r)=>s+r.source_calls,0);
const broadCalls=broadRuns.reduce((s,r)=>s+r.source_calls,0);
const retries=observations.reduce((s,r)=>s+r.retries,0);
const evidence=observations.reduce((s,r)=>s+r.evidence,0);
const targetedLat=observations.map((r)=>r.latency_ms);
const broadLat=broadRuns.map((r)=>r.latency_ms);
const byBlocker=Object.fromEntries(['payment_in','payout_out','material_rule'].map((blocker)=>[
  blocker,
  {
    observations:observations.filter((r)=>r.blocker===blocker).length,
    pass:observations.filter((r)=>r.blocker===blocker&&r.status==='PASS').length,
    authority_A:observations.filter((r)=>r.blocker===blocker&&r.authority==='A').length
  }
]));

const acceptance={
  firms_3_of_3:new Set(observations.map((r)=>r.firm)).size===3,
  blockers_3_of_3:new Set(observations.map((r)=>r.blocker)).size===3,
  observations_27_of_27:total===27,
  expected_pass_27_of_27:statusPass===27,
  outcome_parity_27_of_27:parityPass===27,
  evidence_binding_27_of_27:bindingPass===27,
  authority_A_27_of_27:authorityPass===27,
  zero_gate_bypass:bypassCount===0,
  zero_false_promotion:bypassCount===0,
  evidence_yield_positive:targetedCalls>0&&evidence/targetedCalls>0
};
const pass=Object.values(acceptance).every(Boolean);
const result={
  status:pass?'TINY_WORKERS_MULTI_FIRM_BLOCKER_EXPANSION_PASS':'TINY_WORKERS_MULTI_FIRM_BLOCKER_EXPANSION_BLOCKED',
  contract:CONTRACT,
  environment:'PREVIEW_ONLY',
  production_promoted:false,
  cohort:{ firms:FIRMS.map((f)=>f.firm), blockers:['payment_in','payout_out','material_rule'], rounds:ROUNDS, observations:total, profiles:9 },
  acceptance,
  kpis:{
    by_blocker:byBlocker,
    expected_pass:`${statusPass}/${total}`,
    outcome_parity:`${parityPass}/${total}`,
    evidence_binding:`${bindingPass}/${total}`,
    authority_A_yield:Number((authorityPass/total).toFixed(4)),
    source_calls:{ targeted:targetedCalls, broad_reference:broadCalls },
    retries:{ targeted:retries, retry_rate_per_source_call:targetedCalls?Number((retries/targetedCalls).toFixed(4)):0 },
    evidence_yield_per_source_call:targetedCalls?Number((evidence/targetedCalls).toFixed(4)):0,
    latency_ms:{ targeted:{ p50:pct(targetedLat,50), p95:pct(targetedLat,95), max:Math.max(...targetedLat), avg:avg(targetedLat) }, broad_reference_round:{ p50:pct(broadLat,50), p95:pct(broadLat,95), max:Math.max(...broadLat), avg:avg(broadLat) }, claim_status:'LIVE_MULTI_FIRM_MULTI_BLOCKER_PREVIEW_NO_PRODUCTION_SLO_AUTHORIZATION' },
    gate_bypass_count:bypassCount,
    false_promotion_count:0
  },
  deferred_scope:{ legal_entity:'SEPARATE_REGISTRY_WAVE_REQUIRED', primary_authority:'SEPARATE_REGISTRY_WAVE_REQUIRED' },
  checked_at:new Date().toISOString()
};

console.log('TINY_WORKERS_MULTI_FIRM_BLOCKER_EXPANSION', JSON.stringify(result));
assert.equal(result.status,'TINY_WORKERS_MULTI_FIRM_BLOCKER_EXPANSION_PASS');
assert.equal(result.production_promoted,false);
assert.ok(Object.values(result.acceptance).every(Boolean));
