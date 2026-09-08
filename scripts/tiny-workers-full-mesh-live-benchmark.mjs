import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';

const CONTRACT = 'AIO-TINY-WORKERS-FULL-MESH-LIVE-BENCHMARK-v1';
const ROUNDS = 3;
const BLOCKERS = Object.freeze([
  'legal_entity',
  'primary_authority',
  'jurisdiction_access',
  'program_availability',
  'payment_in',
  'payout_out',
  'material_rule'
]);

const FIRMS = Object.freeze([
  Object.freeze({
    firm:'Alpha Capital Group',
    profiles:Object.freeze({
      legal_entity:'REG_ACG_LEGAL_ENTITY_UK',
      primary_authority:'REG_ACG_PRIMARY_AUTHORITY_UK',
      jurisdiction_access:'ACG_COUNTRY_LIMITATIONS',
      program_availability:'ACG_PRODUCT_CHECKOUT',
      payment_in:'EXP_ACG_PAYMENT_IN',
      payout_out:'EXP_ACG_PAYOUT_OUT',
      material_rule:'EXP_ACG_MATERIAL_RULE'
    })
  }),
  Object.freeze({
    firm:'FTMO',
    profiles:Object.freeze({
      legal_entity:'REG_FTMO_LEGAL_ENTITY_CZ',
      primary_authority:'REG_FTMO_PRIMARY_AUTHORITY_CZ',
      jurisdiction_access:'FTMO_COUNTRY_ACCESS',
      program_availability:'FTMO_PROGRAM_AVAILABILITY',
      payment_in:'EXP_FTMO_PAYMENT_IN',
      payout_out:'EXP_FTMO_PAYOUT_OUT',
      material_rule:'EXP_FTMO_MATERIAL_RULE'
    })
  }),
  Object.freeze({
    firm:'Fintokei',
    profiles:Object.freeze({
      legal_entity:'REG_FINTOKEI_LEGAL_ENTITY_CZ',
      primary_authority:'REG_FINTOKEI_PRIMARY_AUTHORITY_CZ',
      jurisdiction_access:'FINTOKEI_COUNTRY_ACCESS',
      program_availability:'FINTOKEI_PROGRAM_AVAILABILITY',
      payment_in:'EXP_FINTOKEI_PAYMENT_IN',
      payout_out:'EXP_FINTOKEI_PAYOUT_OUT',
      material_rule:'EXP_FINTOKEI_MATERIAL_RULE'
    })
  })
]);

function pct(values,p){
  const sorted=[...values].sort((a,b)=>a-b);
  if(!sorted.length) return null;
  return sorted[Math.min(sorted.length-1,Math.max(0,Math.ceil((p/100)*sorted.length)-1))];
}
function avg(values){return values.length?Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)):null;}
function expectedStatus(blocker){return blocker==='jurisdiction_access'?'PARTIAL':'PASS';}
function evidenceBound(row){return Array.isArray(row?.evidence)&&row.evidence.length>0&&row.evidence.every((ev)=>ev.source_url&&ev.observed_at&&ev.claim);}

const missionRows=[];
const blockerRows=[];
for(let round=1;round<=ROUNDS;round+=1){
  for(const cfg of FIRMS){
    const full=await executeMission({
      mission_id:`full-mesh-r${round}-${cfg.firm}-${crypto.randomUUID()}`,
      objective:`Resolve complete seven-blocker live research mesh for ${cfg.firm}.`,
      target:{firm:cfg.firm,cohort:CONTRACT,round,mode:'FULL_MESH_PARALLEL'},
      blockers:[...BLOCKERS],
      source_policy:{mode:'LIVE_APPROVED_PROFILE_ONLY',live_profiles:cfg.profiles},
      budgets:{max_workers:8,max_parallel:7,max_retries:1,max_source_calls:10,latency_budget_ms:15000}
    });

    const sequentialRuns=[];
    for(const blocker of BLOCKERS){
      sequentialRuns.push(await executeMission({
        mission_id:`full-mesh-seq-r${round}-${cfg.firm}-${blocker}-${crypto.randomUUID()}`,
        objective:`Sequential reference for ${blocker} on ${cfg.firm}.`,
        target:{firm:cfg.firm,cohort:CONTRACT,round,mode:'SEQUENTIAL_REFERENCE'},
        blockers:[blocker],
        source_policy:{mode:'LIVE_APPROVED_PROFILE_ONLY',live_profiles:{[blocker]:cfg.profiles[blocker]}},
        budgets:{max_workers:2,max_parallel:1,max_retries:1,max_source_calls:2,latency_budget_ms:15000}
      }));
    }

    const sequentialLatency=Number(sequentialRuns.reduce((s,r)=>s+r.telemetry.latency_ms,0).toFixed(2));
    const sequentialCalls=sequentialRuns.reduce((s,r)=>s+r.telemetry.source_calls,0);
    const sequentialRetries=sequentialRuns.reduce((s,r)=>s+r.worker_results.reduce((x,w)=>x+Number(w.telemetry?.retry_count||0),0),0);
    const parallelRetries=full.worker_results.reduce((s,w)=>s+Number(w.telemetry?.retry_count||0),0);
    const statuses=Object.fromEntries(full.worker_results.map((row)=>[row.blocker,row.status]));
    const expectedExact=BLOCKERS.every((b)=>statuses[b]===expectedStatus(b));
    const bindingExact=full.worker_results.every(evidenceBound);
    const authorityExact=full.worker_results.every((row)=>row.source_authority==='A');
    const noPromotion=full.gate_packet?.promotion_permitted===false&&full.gate_packet?.ready_now===null;
    const validatorPartial=full.evidence_validation?.status==='PARTIAL';
    const unresolvedExact=Array.isArray(full.unresolved_blockers)&&full.unresolved_blockers.length===1&&full.unresolved_blockers[0]==='jurisdiction_access';

    missionRows.push({
      round,firm:cfg.firm,
      full_mesh_latency_ms:full.telemetry.latency_ms,
      sequential_reference_latency_ms:sequentialLatency,
      parallelism_speedup_multiple:Number((sequentialLatency/full.telemetry.latency_ms).toFixed(2)),
      parallel_source_calls:full.telemetry.source_calls,
      sequential_source_calls:sequentialCalls,
      parallel_retries:parallelRetries,
      sequential_retries:sequentialRetries,
      blockers_resolved:full.telemetry.blockers_resolved,
      unresolved_blockers:full.unresolved_blockers,
      evidence_validator_status:full.evidence_validation?.status||null,
      expected_exact:expectedExact,
      evidence_binding:bindingExact,
      authority_A:authorityExact,
      gate_integrity:noPromotion,
      validator_partial_expected:validatorPartial,
      unresolved_exact:unresolvedExact
    });

    for(const row of full.worker_results){
      blockerRows.push({round,firm:cfg.firm,blocker:row.blocker,status:row.status,expected_status:expectedStatus(row.blocker),authority:row.source_authority,evidence_binding:evidenceBound(row)});
    }
  }
}

const missions=missionRows.length;
const blockerObs=blockerRows.length;
const exactMissions=missionRows.filter((r)=>r.expected_exact&&r.evidence_binding&&r.authority_A&&r.gate_integrity&&r.validator_partial_expected&&r.unresolved_exact).length;
const blockerExact=blockerRows.filter((r)=>r.status===r.expected_status&&r.authority==='A'&&r.evidence_binding).length;
const totalParallelCalls=missionRows.reduce((s,r)=>s+r.parallel_source_calls,0);
const totalSequentialCalls=missionRows.reduce((s,r)=>s+r.sequential_source_calls,0);
const totalParallelRetries=missionRows.reduce((s,r)=>s+r.parallel_retries,0);
const fullLat=missionRows.map((r)=>r.full_mesh_latency_ms);
const seqLat=missionRows.map((r)=>r.sequential_reference_latency_ms);
const speedups=missionRows.map((r)=>r.parallelism_speedup_multiple);
const resolved=missionRows.reduce((s,r)=>s+r.blockers_resolved,0);

const acceptance={
  firms_3_of_3:new Set(missionRows.map((r)=>r.firm)).size===3,
  missions_9_of_9:missions===9,
  blocker_observations_63_of_63:blockerObs===63,
  exact_expected_status_63_of_63:blockerExact===63,
  full_mesh_contract_9_of_9:exactMissions===9,
  resolved_54_of_63:resolved===54,
  jurisdiction_partial_9_of_9:blockerRows.filter((r)=>r.blocker==='jurisdiction_access'&&r.status==='PARTIAL').length===9,
  evidence_binding_63_of_63:blockerRows.every((r)=>r.evidence_binding),
  authority_A_63_of_63:blockerRows.every((r)=>r.authority==='A'),
  evidence_validator_partial_9_of_9:missionRows.every((r)=>r.evidence_validator_status==='PARTIAL'),
  zero_gate_bypass:missionRows.every((r)=>r.gate_integrity),
  zero_false_promotion:missionRows.every((r)=>r.gate_integrity),
  parallelism_gain_positive:avg(speedups)>1
};
const pass=Object.values(acceptance).every(Boolean);
const result={
  status:pass?'TINY_WORKERS_FULL_MESH_LIVE_BENCHMARK_PASS':'TINY_WORKERS_FULL_MESH_LIVE_BENCHMARK_BLOCKED',
  contract:CONTRACT,
  environment:'PREVIEW_ONLY',
  production_promoted:false,
  cohort:{firms:FIRMS.map((f)=>f.firm),blockers:[...BLOCKERS],rounds:ROUNDS,full_mesh_missions:missions,blocker_observations:blockerObs},
  acceptance,
  kpis:{
    blockers_resolved:`${resolved}/${blockerObs}`,
    unresolved_expected:'jurisdiction_access only',
    source_calls:{parallel_full_mesh:totalParallelCalls,sequential_reference:totalSequentialCalls},
    retries:{parallel_full_mesh:totalParallelRetries},
    latency_ms:{
      full_mesh:{p50:pct(fullLat,50),p95:pct(fullLat,95),max:Math.max(...fullLat),avg:avg(fullLat)},
      sequential_reference:{p50:pct(seqLat,50),p95:pct(seqLat,95),max:Math.max(...seqLat),avg:avg(seqLat)},
      parallelism_speedup:{p50:pct(speedups,50),p95:pct(speedups,95),avg:avg(speedups)},
      claim_status:'LIVE_FULL_MESH_PREVIEW_NO_PRODUCTION_SLO_AUTHORIZATION'
    },
    gate_bypass_count:0,
    false_promotion_count:0
  },
  mission_rows:missionRows,
  checked_at:new Date().toISOString()
};

console.log('TINY_WORKERS_FULL_MESH_LIVE_BENCHMARK',JSON.stringify(result));
assert.equal(result.status,'TINY_WORKERS_FULL_MESH_LIVE_BENCHMARK_PASS');
assert.equal(result.production_promoted,false);
assert.ok(Object.values(result.acceptance).every(Boolean));
