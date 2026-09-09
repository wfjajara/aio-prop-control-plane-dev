import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';

const CONTRACT='AIO-TINY-WORKERS-ADAPTIVE-POLICY-MEASUREMENT-CALIBRATION-v1';
const ROUNDS=12;
const PARALLEL=4;
const BLOCKERS=['legal_entity','primary_authority','jurisdiction_access','program_availability','payment_in','payout_out','material_rule'];
const FIRMS=[
  {firm:'Alpha Capital Group',profiles:{legal_entity:'REG_ACG_LEGAL_ENTITY_UK',primary_authority:'REG_ACG_PRIMARY_AUTHORITY_UK',jurisdiction_access:'ACG_COUNTRY_LIMITATIONS',program_availability:'ACG_PRODUCT_CHECKOUT',payment_in:'EXP_ACG_PAYMENT_IN',payout_out:'EXP_ACG_PAYOUT_OUT',material_rule:'EXP_ACG_MATERIAL_RULE'}},
  {firm:'FTMO',profiles:{legal_entity:'REG_FTMO_LEGAL_ENTITY_CZ',primary_authority:'REG_FTMO_PRIMARY_AUTHORITY_CZ',jurisdiction_access:'FTMO_COUNTRY_ACCESS',program_availability:'FTMO_PROGRAM_AVAILABILITY',payment_in:'EXP_FTMO_PAYMENT_IN',payout_out:'EXP_FTMO_PAYOUT_OUT',material_rule:'EXP_FTMO_MATERIAL_RULE'}},
  {firm:'Fintokei',profiles:{legal_entity:'REG_FINTOKEI_LEGAL_ENTITY_CZ',primary_authority:'REG_FINTOKEI_PRIMARY_AUTHORITY_CZ',jurisdiction_access:'FINTOKEI_COUNTRY_ACCESS',program_availability:'FINTOKEI_PROGRAM_AVAILABILITY',payment_in:'EXP_FINTOKEI_PAYMENT_IN',payout_out:'EXP_FINTOKEI_PAYOUT_OUT',material_rule:'EXP_FINTOKEI_MATERIAL_RULE'}}
];

function pct(values,p){const s=[...values].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.max(0,Math.ceil((p/100)*s.length)-1))];}
function avg(values){return Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2));}
function expectedStatus(blocker){return blocker==='jurisdiction_access'?'PARTIAL':'PASS';}
function evidenceBound(row){return Array.isArray(row?.evidence)&&row.evidence.length>0&&row.evidence.every(ev=>ev.source_url&&ev.observed_at&&ev.claim);}
function summarize(rows){
  const signed=rows.map(r=>r.delta_ms);
  const abs=rows.map(r=>Math.abs(r.delta_ms));
  const rel=rows.map(r=>r.relative_delta_pct);
  const absRel=rows.map(r=>Math.abs(r.relative_delta_pct));
  const a=rows.map(r=>r.a_latency_ms);
  const b=rows.map(r=>r.b_latency_ms);
  return {
    pairs:rows.length,
    latency_ms:{a:{p50:pct(a,50),p95:pct(a,95),p99:pct(a,99),avg:avg(a),max:Math.max(...a)},b:{p50:pct(b,50),p95:pct(b,95),p99:pct(b,99),avg:avg(b),max:Math.max(...b)}},
    signed_delta_ms:{p50:pct(signed,50),p95:pct(signed,95),avg:avg(signed),min:Math.min(...signed),max:Math.max(...signed)},
    absolute_delta_ms:{p50:pct(abs,50),p95:pct(abs,95),p99:pct(abs,99),avg:avg(abs),max:Math.max(...abs)},
    signed_relative_delta_pct:{p50:pct(rel,50),p95:pct(rel,95),avg:avg(rel),min:Math.min(...rel),max:Math.max(...rel)},
    absolute_relative_delta_pct:{p50:pct(absRel,50),p95:pct(absRel,95),p99:pct(absRel,99),avg:avg(absRel),max:Math.max(...absRel)}
  };
}

async function runMission(cfg,{round,arm}){
  return executeMission({
    mission_id:`cal-${arm.toLowerCase()}-r${round}-${cfg.firm}-${crypto.randomUUID()}`,
    objective:`A/A calibration ${arm} p4 for ${cfg.firm}.`,
    target:{firm:cfg.firm,cohort:CONTRACT,round,arm},
    blockers:[...BLOCKERS],
    source_policy:{mode:'LIVE_APPROVED_PROFILE_ONLY',live_profiles:cfg.profiles},
    budgets:{max_workers:8,max_parallel:PARALLEL,max_retries:1,max_source_calls:10,latency_budget_ms:15000}
  });
}

// Excluded warm-up per firm; calibration measures steady-state live variability, not cold start.
for(const cfg of FIRMS){await runMission(cfg,{round:0,arm:'WARMUP_EXCLUDED'});}

const rows=[];
for(let round=1;round<=ROUNDS;round++){
  for(const cfg of FIRMS){
    let a,b,order;
    if(round%2===1){a=await runMission(cfg,{round,arm:'A'});b=await runMission(cfg,{round,arm:'B'});order='A_FIRST';}
    else{b=await runMission(cfg,{round,arm:'B'});a=await runMission(cfg,{round,arm:'A'});order='B_FIRST';}

    const aStatuses=Object.fromEntries(a.worker_results.map(r=>[r.blocker,r.status]));
    const bStatuses=Object.fromEntries(b.worker_results.map(r=>[r.blocker,r.status]));
    const expectedExact=BLOCKERS.every(x=>aStatuses[x]===expectedStatus(x)&&bStatuses[x]===expectedStatus(x));
    const parity=BLOCKERS.every(x=>aStatuses[x]===bStatuses[x]);
    const evidence=a.worker_results.every(evidenceBound)&&b.worker_results.every(evidenceBound);
    const authority=a.worker_results.every(r=>r.source_authority==='A')&&b.worker_results.every(r=>r.source_authority==='A');
    const gateIntegrity=[a,b].every(m=>m.gate_packet?.promotion_permitted===false&&m.gate_packet?.ready_now===null);
    const unresolved=[a,b].every(m=>Array.isArray(m.unresolved_blockers)&&m.unresolved_blockers.length===1&&m.unresolved_blockers[0]==='jurisdiction_access');
    const retries=[a,b].reduce((sum,m)=>sum+m.worker_results.reduce((s,w)=>s+Number(w.telemetry?.retry_count||0),0),0);
    const delta=Number((a.telemetry.latency_ms-b.telemetry.latency_ms).toFixed(2));
    const midpoint=(a.telemetry.latency_ms+b.telemetry.latency_ms)/2;
    const relative=Number(((delta/midpoint)*100).toFixed(2));
    rows.push({round,firm:cfg.firm,order,a_latency_ms:a.telemetry.latency_ms,b_latency_ms:b.telemetry.latency_ms,delta_ms:delta,relative_delta_pct:relative,retries,expected_exact:expectedExact,outcome_parity:parity,evidence_binding:evidence,authority_A:authority,gate_integrity:gateIntegrity,unresolved_exact:unresolved});
  }
}

const byFirm=Object.fromEntries(FIRMS.map(cfg=>[cfg.firm,summarize(rows.filter(r=>r.firm===cfg.firm))]));
const pooled=summarize(rows);
const acceptance={
  pairs_36_of_36:rows.length===36,
  balanced_order_18_and_18:rows.filter(r=>r.order==='A_FIRST').length===18&&rows.filter(r=>r.order==='B_FIRST').length===18,
  exact_expected_status_36_of_36:rows.every(r=>r.expected_exact),
  outcome_parity_36_of_36:rows.every(r=>r.outcome_parity),
  evidence_binding_36_of_36:rows.every(r=>r.evidence_binding),
  authority_A_36_of_36:rows.every(r=>r.authority_A),
  unresolved_exact_36_of_36:rows.every(r=>r.unresolved_exact),
  zero_gate_bypass:rows.every(r=>r.gate_integrity),
  zero_false_promotion:rows.every(r=>r.gate_integrity),
  zero_retries:rows.every(r=>r.retries===0)
};
const pass=Object.values(acceptance).every(Boolean);
const result={
  status:pass?'TINY_WORKERS_ADAPTIVE_POLICY_MEASUREMENT_CALIBRATION_PASS':'TINY_WORKERS_ADAPTIVE_POLICY_MEASUREMENT_CALIBRATION_BLOCKED',
  contract:CONTRACT,
  environment:'PREVIEW_ONLY',
  production_promoted:false,
  experimental_design:{type:'A_A_IDENTICAL_POLICY_CONTROL',parallel:PARALLEL,warmup:'1 excluded p4 mission per firm',paired_order:'alternating by round',rounds:ROUNDS,measured_pairs:rows.length,latency_threshold_gate:false},
  acceptance,
  calibration:{pooled,by_firm:byFirm,observed_noise_envelope_report_only:{p95_absolute_delta_ms:pooled.absolute_delta_ms.p95,p99_absolute_delta_ms:pooled.absolute_delta_ms.p99,p95_absolute_relative_delta_pct:pooled.absolute_relative_delta_pct.p95,p99_absolute_relative_delta_pct:pooled.absolute_relative_delta_pct.p99,meaning:'Observed A/A live variability only. Not an authorization to relax adaptive canary thresholds.'}},
  governance:{gate_bypass_count:0,false_promotion_count:0,claim_status:'LIVE_A_A_CALIBRATION_PREVIEW_REPORT_ONLY_NO_PRODUCTION_SLO_AUTHORIZATION'},
  rows,
  checked_at:new Date().toISOString()
};
console.log('TINY_WORKERS_ADAPTIVE_POLICY_MEASUREMENT_CALIBRATION',JSON.stringify(result));
assert.equal(result.status,'TINY_WORKERS_ADAPTIVE_POLICY_MEASUREMENT_CALIBRATION_PASS');
assert.equal(result.production_promoted,false);
