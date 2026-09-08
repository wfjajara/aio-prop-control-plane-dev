import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';

const CONTRACT='AIO-TINY-WORKERS-END-TO-END-STRESS-v1';
const ROUNDS=4;
const PARALLEL_LEVELS=Object.freeze([1,2,3,4,7]);
const BLOCKERS=Object.freeze(['legal_entity','primary_authority','jurisdiction_access','program_availability','payment_in','payout_out','material_rule']);
const FIRMS=Object.freeze([
  Object.freeze({firm:'Alpha Capital Group',profiles:Object.freeze({legal_entity:'REG_ACG_LEGAL_ENTITY_UK',primary_authority:'REG_ACG_PRIMARY_AUTHORITY_UK',jurisdiction_access:'ACG_COUNTRY_LIMITATIONS',program_availability:'ACG_PRODUCT_CHECKOUT',payment_in:'EXP_ACG_PAYMENT_IN',payout_out:'EXP_ACG_PAYOUT_OUT',material_rule:'EXP_ACG_MATERIAL_RULE'})}),
  Object.freeze({firm:'FTMO',profiles:Object.freeze({legal_entity:'REG_FTMO_LEGAL_ENTITY_CZ',primary_authority:'REG_FTMO_PRIMARY_AUTHORITY_CZ',jurisdiction_access:'FTMO_COUNTRY_ACCESS',program_availability:'FTMO_PROGRAM_AVAILABILITY',payment_in:'EXP_FTMO_PAYMENT_IN',payout_out:'EXP_FTMO_PAYOUT_OUT',material_rule:'EXP_FTMO_MATERIAL_RULE'})}),
  Object.freeze({firm:'Fintokei',profiles:Object.freeze({legal_entity:'REG_FINTOKEI_LEGAL_ENTITY_CZ',primary_authority:'REG_FINTOKEI_PRIMARY_AUTHORITY_CZ',jurisdiction_access:'FINTOKEI_COUNTRY_ACCESS',program_availability:'FINTOKEI_PROGRAM_AVAILABILITY',payment_in:'EXP_FINTOKEI_PAYMENT_IN',payout_out:'EXP_FINTOKEI_PAYOUT_OUT',material_rule:'EXP_FINTOKEI_MATERIAL_RULE'})})
]);

function pct(values,p){const s=[...values].sort((a,b)=>a-b);return s.length?s[Math.min(s.length-1,Math.max(0,Math.ceil((p/100)*s.length)-1))]:null;}
function avg(values){return values.length?Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)):null;}
function expectedStatus(blocker){return blocker==='jurisdiction_access'?'PARTIAL':'PASS';}
function evidenceBound(row){return Array.isArray(row?.evidence)&&row.evidence.length>0&&row.evidence.every((ev)=>ev?.source_url&&ev?.observed_at&&ev?.claim);}
function statusSignature(trace){return BLOCKERS.map((b)=>`${b}:${trace.worker_results.find((r)=>r.blocker===b)?.status||'MISSING'}`).join('|');}

const rows=[];
for(let round=1;round<=ROUNDS;round+=1){
  for(const cfg of FIRMS){
    for(const maxParallel of PARALLEL_LEVELS){
      const trace=await executeMission({
        mission_id:`stress-r${round}-${cfg.firm}-p${maxParallel}-${crypto.randomUUID()}`,
        objective:`Stress full-mesh research for ${cfg.firm} with max_parallel=${maxParallel}.`,
        target:{firm:cfg.firm,cohort:CONTRACT,round,max_parallel:maxParallel},
        blockers:[...BLOCKERS],
        source_policy:{mode:'LIVE_APPROVED_PROFILE_ONLY',live_profiles:cfg.profiles},
        budgets:{max_workers:8,max_parallel:maxParallel,max_retries:1,max_source_calls:10,latency_budget_ms:15000}
      });
      const expectedExact=BLOCKERS.every((b)=>trace.worker_results.find((r)=>r.blocker===b)?.status===expectedStatus(b));
      const evidenceExact=trace.worker_results.every(evidenceBound);
      const authorityExact=trace.worker_results.every((r)=>r.source_authority==='A');
      const gateIntegrity=trace.gate_packet?.promotion_permitted===false&&trace.gate_packet?.ready_now===null;
      const unresolvedExact=trace.unresolved_blockers?.length===1&&trace.unresolved_blockers[0]==='jurisdiction_access';
      const validatorExpected=trace.evidence_validation?.status==='PARTIAL';
      const retries=trace.worker_results.reduce((s,w)=>s+Number(w.telemetry?.retry_count||0),0);
      rows.push({round,firm:cfg.firm,max_parallel:maxParallel,latency_ms:trace.telemetry.latency_ms,source_calls:trace.telemetry.source_calls,retries,blockers_resolved:trace.telemetry.blockers_resolved,status_signature:statusSignature(trace),expected_exact:expectedExact,evidence_binding:evidenceExact,authority_A:authorityExact,gate_integrity:gateIntegrity,unresolved_exact:unresolvedExact,validator_partial_expected:validatorExpected,latency_budget_breached:trace.telemetry.latency_budget_breached});
    }
  }
}

const totalMissions=rows.length;
const blockerObservations=totalMissions*BLOCKERS.length;
const totalSourceCalls=rows.reduce((s,r)=>s+r.source_calls,0);
const totalRetries=rows.reduce((s,r)=>s+r.retries,0);
const retryRate=totalSourceCalls?Number((totalRetries/totalSourceCalls).toFixed(4)):0;
const exactRows=rows.filter((r)=>r.expected_exact&&r.evidence_binding&&r.authority_A&&r.gate_integrity&&r.unresolved_exact&&r.validator_partial_expected&&!r.latency_budget_breached);
const signatureSets=FIRMS.map((f)=>({firm:f.firm,signatures:new Set(rows.filter((r)=>r.firm===f.firm).map((r)=>r.status_signature)).size}));
const byParallel=Object.fromEntries(PARALLEL_LEVELS.map((level)=>{
  const group=rows.filter((r)=>r.max_parallel===level);
  const lat=group.map((r)=>r.latency_ms);
  return [String(level),{missions:group.length,p50:pct(lat,50),p95:pct(lat,95),max:Math.max(...lat),avg:avg(lat),retries:group.reduce((s,r)=>s+r.retries,0),source_calls:group.reduce((s,r)=>s+r.source_calls,0)}];
}));
const baselineAvg=byParallel['1'].avg;
for(const level of PARALLEL_LEVELS){byParallel[String(level)].speedup_vs_p1_avg=Number((baselineAvg/byParallel[String(level)].avg).toFixed(2));}
const bestLevel=[...PARALLEL_LEVELS].sort((a,b)=>byParallel[String(a)].avg-byParallel[String(b)].avg)[0];

const acceptance={
  firms_3_of_3:new Set(rows.map((r)=>r.firm)).size===3,
  parallel_levels_5_of_5:new Set(rows.map((r)=>r.max_parallel)).size===5,
  missions_60_of_60:totalMissions===60,
  blocker_observations_420_of_420:blockerObservations===420,
  exact_contract_60_of_60:exactRows.length===60,
  status_consistency_all_firms:signatureSets.every((x)=>x.signatures===1),
  blockers_resolved_360_of_420:rows.reduce((s,r)=>s+r.blockers_resolved,0)===360,
  jurisdiction_partial_60_of_60:rows.every((r)=>r.unresolved_exact),
  evidence_binding_60_of_60:rows.every((r)=>r.evidence_binding),
  authority_A_60_of_60:rows.every((r)=>r.authority_A),
  zero_gate_bypass:rows.every((r)=>r.gate_integrity),
  zero_false_promotion:rows.every((r)=>r.gate_integrity),
  no_latency_budget_breach:rows.every((r)=>!r.latency_budget_breached),
  retry_rate_lte_5pct:retryRate<=0.05,
  adaptive_gain_exists:Math.max(...PARALLEL_LEVELS.map((l)=>byParallel[String(l)].speedup_vs_p1_avg))>1
};
const pass=Object.values(acceptance).every(Boolean);
const result={
  status:pass?'TINY_WORKERS_END_TO_END_STRESS_BENCHMARK_PASS':'TINY_WORKERS_END_TO_END_STRESS_BENCHMARK_BLOCKED',
  contract:CONTRACT,
  environment:'PREVIEW_ONLY',
  production_promoted:false,
  cohort:{firms:FIRMS.map((f)=>f.firm),blockers:[...BLOCKERS],rounds:ROUNDS,parallel_levels:[...PARALLEL_LEVELS],missions:totalMissions,blocker_observations:blockerObservations},
  acceptance,
  kpis:{blockers_resolved:`${rows.reduce((s,r)=>s+r.blockers_resolved,0)}/${blockerObservations}`,source_calls:totalSourceCalls,retries:{count:totalRetries,rate_per_source_call:retryRate},status_signature_variants:Object.fromEntries(signatureSets.map((x)=>[x.firm,x.signatures])),latency_by_parallel:byParallel,best_observed_parallelism_by_avg_latency:bestLevel,claim_status:'LIVE_END_TO_END_STRESS_PREVIEW_NO_PRODUCTION_SLO_AUTHORIZATION',gate_bypass_count:0,false_promotion_count:0},
  rows,
  checked_at:new Date().toISOString()
};
console.log('TINY_WORKERS_END_TO_END_STRESS_BENCHMARK',JSON.stringify(result));
assert.equal(result.status,'TINY_WORKERS_END_TO_END_STRESS_BENCHMARK_PASS');
assert.equal(result.production_promoted,false);
assert.ok(Object.values(result.acceptance).every(Boolean));
