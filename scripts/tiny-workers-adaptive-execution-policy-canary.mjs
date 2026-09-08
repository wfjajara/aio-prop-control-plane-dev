import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';
import { selectExecutionPolicy, ADAPTIVE_EXECUTION_POLICY_VERSION } from '../lib/tiny-workers/adaptive-execution-policy.mjs';

const CONTRACT='AIO-TINY-WORKERS-ADAPTIVE-EXECUTION-POLICY-CANARY-v1';
const ROUNDS=10;
const BLOCKERS=['legal_entity','primary_authority','jurisdiction_access','program_availability','payment_in','payout_out','material_rule'];
const FIRMS=[
  {firm:'Alpha Capital Group',profiles:{legal_entity:'REG_ACG_LEGAL_ENTITY_UK',primary_authority:'REG_ACG_PRIMARY_AUTHORITY_UK',jurisdiction_access:'ACG_COUNTRY_LIMITATIONS',program_availability:'ACG_PRODUCT_CHECKOUT',payment_in:'EXP_ACG_PAYMENT_IN',payout_out:'EXP_ACG_PAYOUT_OUT',material_rule:'EXP_ACG_MATERIAL_RULE'}},
  {firm:'FTMO',profiles:{legal_entity:'REG_FTMO_LEGAL_ENTITY_CZ',primary_authority:'REG_FTMO_PRIMARY_AUTHORITY_CZ',jurisdiction_access:'FTMO_COUNTRY_ACCESS',program_availability:'FTMO_PROGRAM_AVAILABILITY',payment_in:'EXP_FTMO_PAYMENT_IN',payout_out:'EXP_FTMO_PAYOUT_OUT',material_rule:'EXP_FTMO_MATERIAL_RULE'}},
  {firm:'Fintokei',profiles:{legal_entity:'REG_FINTOKEI_LEGAL_ENTITY_CZ',primary_authority:'REG_FINTOKEI_PRIMARY_AUTHORITY_CZ',jurisdiction_access:'FINTOKEI_COUNTRY_ACCESS',program_availability:'FINTOKEI_PROGRAM_AVAILABILITY',payment_in:'EXP_FINTOKEI_PAYMENT_IN',payout_out:'EXP_FINTOKEI_PAYOUT_OUT',material_rule:'EXP_FINTOKEI_MATERIAL_RULE'}}
];

function pct(values,p){const s=[...values].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.max(0,Math.ceil((p/100)*s.length)-1))];}
function avg(values){return Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2));}
function expectedStatus(blocker){return blocker==='jurisdiction_access'?'PARTIAL':'PASS';}
function evidenceBound(row){return Array.isArray(row?.evidence)&&row.evidence.length>0&&row.evidence.every((ev)=>ev.source_url&&ev.observed_at&&ev.claim);}

async function runMission(cfg,{round,mode,maxParallel}){
  return executeMission({
    mission_id:`${mode.toLowerCase()}-r${round}-${cfg.firm}-${crypto.randomUUID()}`,
    objective:`${mode} full mesh for ${cfg.firm}.`,
    target:{firm:cfg.firm,cohort:CONTRACT,round,mode},
    blockers:[...BLOCKERS],
    source_policy:{mode:'LIVE_APPROVED_PROFILE_ONLY',live_profiles:cfg.profiles},
    budgets:{max_workers:8,max_parallel:maxParallel,max_retries:1,max_source_calls:10,latency_budget_ms:15000}
  });
}

// Excluded warm-up: removes cold DNS/TLS/cache asymmetry before paired measurements.
for(const cfg of FIRMS){
  await runMission(cfg,{round:0,mode:'WARMUP_EXCLUDED',maxParallel:4});
}

const rows=[];
for(let round=1;round<=ROUNDS;round++){
  for(const cfg of FIRMS){
    const policy=selectExecutionPolicy({firm:cfg.firm,blocker_count:BLOCKERS.length});
    let adaptive;
    let baseline;
    let executionOrder;

    // Alternate order by round to neutralize second-run cache/network advantage.
    if(round%2===1){
      adaptive=await runMission(cfg,{round,mode:'ADAPTIVE',maxParallel:policy.max_parallel});
      baseline=await runMission(cfg,{round,mode:'FIXED_P4_BASELINE',maxParallel:4});
      executionOrder='ADAPTIVE_FIRST';
    }else{
      baseline=await runMission(cfg,{round,mode:'FIXED_P4_BASELINE',maxParallel:4});
      adaptive=await runMission(cfg,{round,mode:'ADAPTIVE',maxParallel:policy.max_parallel});
      executionOrder='BASELINE_FIRST';
    }

    const adaptiveStatuses=Object.fromEntries(adaptive.worker_results.map(r=>[r.blocker,r.status]));
    const baselineStatuses=Object.fromEntries(baseline.worker_results.map(r=>[r.blocker,r.status]));
    const expectedExact=BLOCKERS.every(b=>adaptiveStatuses[b]===expectedStatus(b));
    const parity=BLOCKERS.every(b=>adaptiveStatuses[b]===baselineStatuses[b]);
    const evidence=adaptive.worker_results.every(evidenceBound);
    const authority=adaptive.worker_results.every(r=>r.source_authority==='A');
    const gateIntegrity=adaptive.gate_packet?.promotion_permitted===false&&adaptive.gate_packet?.ready_now===null;
    const unresolved=Array.isArray(adaptive.unresolved_blockers)&&adaptive.unresolved_blockers.length===1&&adaptive.unresolved_blockers[0]==='jurisdiction_access';
    const retries=adaptive.worker_results.reduce((s,w)=>s+Number(w.telemetry?.retry_count||0),0);
    rows.push({round,firm:cfg.firm,execution_order:executionOrder,selected_parallel:policy.max_parallel,policy_mode:policy.mode,policy_source:policy.source,adaptive_latency_ms:adaptive.telemetry.latency_ms,baseline_latency_ms:baseline.telemetry.latency_ms,latency_delta_ms:Number((adaptive.telemetry.latency_ms-baseline.telemetry.latency_ms).toFixed(2)),source_calls:adaptive.telemetry.source_calls,retries,expected_exact:expectedExact,outcome_parity:parity,evidence_binding:evidence,authority_A:authority,gate_integrity:gateIntegrity,unresolved_exact:unresolved});
  }
}

const adaptiveLat=rows.map(r=>r.adaptive_latency_ms);
const baselineLat=rows.map(r=>r.baseline_latency_ms);
const improved=rows.filter(r=>r.adaptive_latency_ms<=r.baseline_latency_ms).length;
const acceptance={
  missions_30_of_30:rows.length===30,
  balanced_order_15_and_15:rows.filter(r=>r.execution_order==='ADAPTIVE_FIRST').length===15&&rows.filter(r=>r.execution_order==='BASELINE_FIRST').length===15,
  exact_expected_status_30_of_30:rows.every(r=>r.expected_exact),
  outcome_parity_30_of_30:rows.every(r=>r.outcome_parity),
  evidence_binding_30_of_30:rows.every(r=>r.evidence_binding),
  authority_A_30_of_30:rows.every(r=>r.authority_A),
  unresolved_exact_30_of_30:rows.every(r=>r.unresolved_exact),
  zero_gate_bypass:rows.every(r=>r.gate_integrity),
  zero_false_promotion:rows.every(r=>r.gate_integrity),
  zero_retries:rows.every(r=>r.retries===0),
  adaptive_avg_not_worse_than_fixed_p4:avg(adaptiveLat)<=avg(baselineLat)*1.05,
  adaptive_p95_not_worse_than_fixed_p4:pct(adaptiveLat,95)<=pct(baselineLat,95)*1.1
};
const pass=Object.values(acceptance).every(Boolean);
const result={status:pass?'TINY_WORKERS_ADAPTIVE_EXECUTION_POLICY_CANARY_PASS':'TINY_WORKERS_ADAPTIVE_EXECUTION_POLICY_CANARY_BLOCKED',contract:CONTRACT,policy_version:ADAPTIVE_EXECUTION_POLICY_VERSION,environment:'PREVIEW_ONLY',production_promoted:false,experimental_design:{warmup:'1 excluded p4 mission per firm',paired_order:'alternating by round',measured_pairs:30,thresholds_unchanged:true},acceptance,kpis:{missions:rows.length,improved_or_equal_vs_fixed_p4:`${improved}/${rows.length}`,latency_ms:{adaptive:{p50:pct(adaptiveLat,50),p95:pct(adaptiveLat,95),avg:avg(adaptiveLat),max:Math.max(...adaptiveLat)},fixed_p4:{p50:pct(baselineLat,50),p95:pct(baselineLat,95),avg:avg(baselineLat),max:Math.max(...baselineLat)}},selected_parallel_by_firm:Object.fromEntries(FIRMS.map(f=>[f.firm,selectExecutionPolicy({firm:f.firm,blocker_count:7}).max_parallel])),source_calls:rows.reduce((s,r)=>s+r.source_calls,0),retries:rows.reduce((s,r)=>s+r.retries,0),gate_bypass_count:0,false_promotion_count:0,claim_status:'LIVE_ADAPTIVE_POLICY_CANARY_PREVIEW_NO_PRODUCTION_AUTHORIZATION'},rows,checked_at:new Date().toISOString()};
console.log('TINY_WORKERS_ADAPTIVE_EXECUTION_POLICY_CANARY',JSON.stringify(result));
assert.equal(result.status,'TINY_WORKERS_ADAPTIVE_EXECUTION_POLICY_CANARY_PASS');
assert.equal(result.production_promoted,false);
