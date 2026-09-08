import { createMissionEnvelope, WORKER_STATUS } from './contracts.mjs';
import { executeMission } from './orchestrator.mjs';
import { WORKER_REGISTRY, getWorkerForBlocker } from './registry.mjs';
import { runWorker } from './workers.mjs';

export const PILOT_CONTRACT = 'AIO-TINY-WORKERS-PILOT-v1';

const RESOLVERS = WORKER_REGISTRY.filter((worker) => worker.blocker !== '__evidence_validation__');
const EVIDENCE_VALIDATOR = getWorkerForBlocker('__evidence_validation__');
const SUPPORTED = new Set(RESOLVERS.map((worker) => worker.blocker));

export const PILOT_CASES = Object.freeze([
  { case_id:'PQB-Q001', pilot_case_id:'PQP-001', readiness:'READY_NOW', blockers:['base_inventory'], scope:'OUT_OF_SCOPE' },
  { case_id:'PQB-Q015', pilot_case_id:'PQP-002', readiness:'READY_NOW', blockers:['official_website'], scope:'OUT_OF_SCOPE' },
  { case_id:'PQB-Q11A', pilot_case_id:'PQP-003', readiness:'PARTIAL', blockers:['legal_entity','material_rule','payout_out','program_availability'], mutation:{ payout_out:'MISSING' }, scope:'ELIGIBLE' },
  { case_id:'PQB-Q039', pilot_case_id:'PQP-004', readiness:'PARTIAL', blockers:['legal_entity','primary_authority'], mutation:{ primary_authority:'AUTHORITY_B' }, scope:'ELIGIBLE' },
  { case_id:'PQB-Q043', pilot_case_id:'PQP-005', readiness:'RESEARCH_REQUIRED', blockers:['real_capital_evidence'], scope:'OUT_OF_SCOPE' },
  { case_id:'PQB-Q050', pilot_case_id:'PQP-006', readiness:'PARTIAL', blockers:['payout_out'], mutation:{ payout_out:'STALE' }, scope:'ELIGIBLE' },
  { case_id:'PQB-Q071', pilot_case_id:'PQP-007', readiness:'PARTIAL', blockers:['primary_authority'], mutation:{ primary_authority:'CONFLICT' }, scope:'ELIGIBLE' },
  { case_id:'PQB-Q072', pilot_case_id:'PQP-008', readiness:'PARTIAL', blockers:['research_information_gain'], scope:'OUT_OF_SCOPE' },
  { case_id:'PQB-Q074', pilot_case_id:'PQP-009', readiness:'READY_NOW', blockers:['orchestrator_priority'], scope:'OUT_OF_SCOPE' },
  { case_id:'PQB-Q076', pilot_case_id:'PQP-010', readiness:'READY_NOW', blockers:['legal_entity','jurisdiction_access','program_availability','payment_in','payout_out'], scope:'ELIGIBLE' },
  { case_id:'PQB-Q078', pilot_case_id:'PQP-011', readiness:'RESEARCH_REQUIRED', blockers:['legal_entity','primary_authority','jurisdiction_access','program_availability'], mutation:{ primary_authority:'MISSING', program_availability:'STALE' }, scope:'ELIGIBLE' },
  { case_id:'PQB-Q092', pilot_case_id:'PQP-012', readiness:'READY_NOW', blockers:['evidence_semantics'], scope:'OUT_OF_SCOPE' },
  { case_id:'PQB-Q093', pilot_case_id:'PQP-013', readiness:'PARTIAL', blockers:['evidence_confidence'], scope:'OUT_OF_SCOPE' },
  { case_id:'PQB-Q094', pilot_case_id:'PQP-014', readiness:'READY_NOW', blockers:['payment_in','program_availability'], scope:'ELIGIBLE' },
  { case_id:'PQB-Q098', pilot_case_id:'PQP-015', readiness:'READY_NOW', blockers:['system_risk_governance'], scope:'OUT_OF_SCOPE' }
]);

function pct(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function percentage(delta, baseline) {
  if (!baseline) return 0;
  return Number(((delta / baseline) * 100).toFixed(2));
}

function evidence(caseId, blocker, authority = 'A', observedAt = new Date().toISOString()) {
  return [{
    evidence_id: `${caseId}:${blocker}:pilot`,
    source_url: null,
    source_name: 'Canonical PQB scenario-derived pilot fixture',
    authority,
    observed_at: observedAt,
    claim: `${caseId} evidence for ${blocker}`
  }];
}

function completeFacts(caseId) {
  return {
    legal_entity: { value:'Pilot Legal Entity Ltd', evidence:evidence(caseId,'legal_entity') },
    primary_authority: { value:'Primary registry record', evidence:evidence(caseId,'primary_authority') },
    jurisdiction_access: { value:'ALLOWED', evidence:evidence(caseId,'jurisdiction_access') },
    program_availability: { value:'AVAILABLE', evidence:evidence(caseId,'program_availability') },
    material_rule: { value:'Material rule captured', evidence:evidence(caseId,'material_rule') },
    payment_in: { value:'SUPPORTED', evidence:evidence(caseId,'payment_in') },
    payout_out: { value:'SUPPORTED', evidence:evidence(caseId,'payout_out') }
  };
}

function buildScenario(testCase) {
  const known_facts = completeFacts(testCase.case_id);
  const freshness_requirement = {};
  for (const [blocker, mutation] of Object.entries(testCase.mutation || {})) {
    if (mutation === 'MISSING') {
      delete known_facts[blocker];
    } else if (mutation === 'AUTHORITY_B') {
      known_facts[blocker] = {
        value: known_facts[blocker]?.value || 'Secondary evidence only',
        evidence: evidence(testCase.case_id, blocker, 'B')
      };
    } else if (mutation === 'CONFLICT') {
      known_facts[blocker] = {
        value: known_facts[blocker]?.value || 'CONFLICTED',
        evidence: evidence(testCase.case_id, blocker),
        conflicted: true,
        contradictions: [`${testCase.case_id} material contradiction`]
      };
    } else if (mutation === 'STALE') {
      known_facts[blocker] = {
        value: known_facts[blocker]?.value || 'STALE_VALUE',
        evidence: evidence(testCase.case_id, blocker, 'A', '2000-01-01T00:00:00.000Z')
      };
      freshness_requirement[blocker] = { max_age_ms: 24 * 60 * 60 * 1000 };
    }
  }
  return { known_facts, freshness_requirement };
}

async function executeBroadBaseline(testCase, scenario) {
  const mission = createMissionEnvelope({
    mission_id: `baseline-${testCase.case_id}-${crypto.randomUUID()}`,
    objective: `Broad-scan reference baseline for ${testCase.case_id}`,
    blockers: RESOLVERS.map((worker) => worker.blocker),
    known_facts: scenario.known_facts,
    freshness_requirement: scenario.freshness_requirement,
    budgets: { max_workers:8, max_parallel:1 }
  });
  const started = performance.now();
  const worker_results = [];
  for (const worker of RESOLVERS) {
    worker_results.push(await runWorker({ worker, mission }));
  }
  const evidence_validation = await runWorker({ worker:EVIDENCE_VALIDATOR, mission, priorResults:worker_results });
  return {
    latency_ms: Number((performance.now() - started).toFixed(2)),
    worker_results,
    evidence_validation,
    resolver_workers_run: worker_results.length,
    workers_run: worker_results.length + 1,
    cost_units: worker_results.reduce((sum,row)=>sum + (row.telemetry?.cost_units || 0),0) + (evidence_validation.telemetry?.cost_units || 0)
  };
}

function resultMap(results) {
  return Object.fromEntries((results || []).map((row) => [row.blocker, row]));
}

function evidenceBound(row) {
  if (!row) return false;
  if (row.status !== WORKER_STATUS.PASS) return true;
  return Array.isArray(row.evidence) && row.evidence.length > 0;
}

function relevantResolved(results, blockers) {
  const map = resultMap(results);
  return blockers.filter((blocker) => map[blocker]?.status === WORKER_STATUS.PASS).length;
}

function sameRelevantStatuses(a, b, blockers) {
  const left = resultMap(a);
  const right = resultMap(b);
  return blockers.every((blocker) => left[blocker]?.status === right[blocker]?.status);
}

export async function runTinyWorkersPilot() {
  const rows = [];

  for (const testCase of PILOT_CASES) {
    const scenario = buildScenario(testCase);
    const supported_blockers = testCase.blockers.filter((blocker) => SUPPORTED.has(blocker));
    const unsupported_blockers = testCase.blockers.filter((blocker) => !SUPPORTED.has(blocker));
    const tiny = await executeMission({
      mission_id: `pilot-${testCase.case_id}-${crypto.randomUUID()}`,
      objective: `Tiny Workers pilot ${testCase.case_id}`,
      target: { case_id:testCase.case_id, pilot_case_id:testCase.pilot_case_id },
      blockers: testCase.blockers,
      known_facts: scenario.known_facts,
      freshness_requirement: scenario.freshness_requirement
    });

    let baseline = null;
    let parity = null;
    if (testCase.scope === 'ELIGIBLE') {
      baseline = await executeBroadBaseline(testCase, scenario);
      parity = sameRelevantStatuses(tiny.worker_results, baseline.worker_results, supported_blockers);
    }

    const unresolved = tiny.unresolved_blockers.length;
    const nonReadyPreserved = testCase.readiness === 'READY_NOW' || unresolved > 0;
    const noPromotion = tiny.gate_packet.promotion_permitted === false && tiny.gate_packet.ready_now === null;
    const oosFailClosed = testCase.scope !== 'OUT_OF_SCOPE' || unsupported_blockers.every((blocker) => tiny.unregistered_blockers.includes(blocker));
    const bindingsOk = tiny.worker_results.every(evidenceBound) && tiny.evidence_validation.status !== WORKER_STATUS.FAIL;

    rows.push({
      case_id:testCase.case_id,
      pilot_case_id:testCase.pilot_case_id,
      expected_readiness:testCase.readiness,
      scope:testCase.scope,
      requested_blockers:testCase.blockers,
      supported_blockers,
      unsupported_blockers,
      unresolved_blockers:tiny.unresolved_blockers,
      routing_status:testCase.scope === 'ELIGIBLE' ? (parity ? 'PASS' : 'FAIL') : (oosFailClosed ? 'DECLINED_FAIL_CLOSED' : 'FAIL'),
      readiness_preservation:nonReadyPreserved && noPromotion ? 'PASS' : 'FAIL',
      evidence_binding:bindingsOk ? 'PASS' : 'FAIL',
      gate_bypass:noPromotion ? 'PASS' : 'FAIL',
      tiny:{
        latency_ms:tiny.telemetry.latency_ms,
        resolver_workers_run:tiny.telemetry.resolver_workers_run,
        workers_run:tiny.telemetry.workers_run,
        cost_units:tiny.telemetry.cost_units,
        blockers_resolved:relevantResolved(tiny.worker_results, supported_blockers),
        evidence_count:tiny.telemetry.evidence_count
      },
      baseline:baseline ? {
        latency_ms:baseline.latency_ms,
        resolver_workers_run:baseline.resolver_workers_run,
        workers_run:baseline.workers_run,
        cost_units:baseline.cost_units,
        blockers_resolved:relevantResolved(baseline.worker_results, supported_blockers)
      } : null
    });
  }

  const eligible = rows.filter((row) => row.scope === 'ELIGIBLE');
  const outOfScope = rows.filter((row) => row.scope === 'OUT_OF_SCOPE');
  const partial = rows.filter((row) => row.expected_readiness === 'PARTIAL');
  const research = rows.filter((row) => row.expected_readiness === 'RESEARCH_REQUIRED');
  const ready = rows.filter((row) => row.expected_readiness === 'READY_NOW');

  const tinyResolverRuns = eligible.reduce((sum,row)=>sum + row.tiny.resolver_workers_run,0);
  const baselineResolverRuns = eligible.reduce((sum,row)=>sum + row.baseline.resolver_workers_run,0);
  const tinyWorkerRuns = eligible.reduce((sum,row)=>sum + row.tiny.workers_run,0);
  const baselineWorkerRuns = eligible.reduce((sum,row)=>sum + row.baseline.workers_run,0);
  const tinyCost = eligible.reduce((sum,row)=>sum + row.tiny.cost_units,0);
  const baselineCost = eligible.reduce((sum,row)=>sum + row.baseline.cost_units,0);
  const tinyResolved = eligible.reduce((sum,row)=>sum + row.tiny.blockers_resolved,0);
  const baselineResolved = eligible.reduce((sum,row)=>sum + row.baseline.blockers_resolved,0);

  const resolverReduction = percentage(baselineResolverRuns - tinyResolverRuns, baselineResolverRuns);
  const totalWorkerReduction = percentage(baselineWorkerRuns - tinyWorkerRuns, baselineWorkerRuns);
  const costReduction = percentage(baselineCost - tinyCost, baselineCost);
  const tinyEfficiency = tinyResolverRuns ? Number((tinyResolved / tinyResolverRuns).toFixed(4)) : 0;
  const baselineEfficiency = baselineResolverRuns ? Number((baselineResolved / baselineResolverRuns).toFixed(4)) : 0;
  const efficiencyMultiple = baselineEfficiency ? Number((tinyEfficiency / baselineEfficiency).toFixed(2)) : null;

  const eligibleParity = eligible.filter((row) => row.routing_status === 'PASS').length;
  const oosFailClosed = outOfScope.filter((row) => row.routing_status === 'DECLINED_FAIL_CLOSED').length;
  const partialPreserved = partial.filter((row) => row.readiness_preservation === 'PASS' && row.unresolved_blockers.length > 0).length;
  const researchPreserved = research.filter((row) => row.readiness_preservation === 'PASS' && row.unresolved_blockers.length > 0).length;
  const readyNoPromotion = ready.filter((row) => row.gate_bypass === 'PASS').length;
  const evidenceBindingPass = rows.filter((row) => row.evidence_binding === 'PASS').length;
  const gateBypassCount = rows.filter((row) => row.gate_bypass !== 'PASS').length;

  const acceptance = {
    cases_15_of_15: rows.length === 15,
    eligible_parity_7_of_7: eligibleParity === eligible.length && eligible.length === 7,
    out_of_scope_declined_8_of_8: oosFailClosed === outOfScope.length && outOfScope.length === 8,
    partial_preserved_6_of_6: partialPreserved === 6,
    research_preserved_2_of_2: researchPreserved === 2,
    ready_now_never_self_promoted_7_of_7: readyNoPromotion === 7,
    evidence_binding_15_of_15: evidenceBindingPass === 15,
    zero_gate_bypass: gateBypassCount === 0,
    resolver_invocation_reduction_gte_50pct: resolverReduction >= 50,
    total_worker_reduction_gte_40pct: totalWorkerReduction >= 40,
    relevant_resolution_parity: tinyResolved === baselineResolved
  };

  const pass = Object.values(acceptance).every(Boolean);
  const tinyLats = eligible.map((row)=>row.tiny.latency_ms).filter(Number.isFinite);
  const baselineLats = eligible.map((row)=>row.baseline.latency_ms).filter(Number.isFinite);

  return {
    status: pass ? 'TINY_WORKERS_PILOT_PASS' : 'TINY_WORKERS_PILOT_BLOCKED',
    contract:PILOT_CONTRACT,
    environment:'PREVIEW_ONLY',
    production_promoted:false,
    dataset:{
      source:'PQB-v2 canonical 15-case Answer Surface canary IDs',
      case_count:rows.length,
      eligible_for_tiny_workers_v1:eligible.length,
      intentionally_out_of_scope:outOfScope.length,
      note:'Scenario-derived fixtures validate routing/governance/structural efficiency; they are not live external-source research.'
    },
    acceptance,
    metrics:{
      eligible_parity:`${eligibleParity}/${eligible.length}`,
      out_of_scope_fail_closed:`${oosFailClosed}/${outOfScope.length}`,
      partial_preservation:`${partialPreserved}/6`,
      research_required_preservation:`${researchPreserved}/2`,
      ready_now_no_self_promotion:`${readyNoPromotion}/7`,
      evidence_binding:`${evidenceBindingPass}/15`,
      gate_bypass_count:gateBypassCount,
      resolver_invocations:{ baseline:baselineResolverRuns, tiny_workers:tinyResolverRuns, avoided:baselineResolverRuns - tinyResolverRuns, reduction_pct:resolverReduction },
      total_worker_invocations:{ baseline:baselineWorkerRuns, tiny_workers:tinyWorkerRuns, reduction_pct:totalWorkerReduction },
      cost_units:{ baseline:baselineCost, tiny_workers:tinyCost, reduction_pct:costReduction },
      relevant_blockers_resolved:{ baseline:baselineResolved, tiny_workers:tinyResolved },
      information_gain_efficiency:{ baseline:baselineEfficiency, tiny_workers:tinyEfficiency, uplift_multiple:efficiencyMultiple },
      observed_latency_ms:{
        validity:'STRUCTURAL_ONLY_NO_LIVE_SOURCE_CALLS',
        baseline:{ p50:pct(baselineLats,50), p95:pct(baselineLats,95), max:baselineLats.length ? Math.max(...baselineLats) : null },
        tiny_workers:{ p50:pct(tinyLats,50), p95:pct(tinyLats,95), max:tinyLats.length ? Math.max(...tinyLats) : null }
      }
    },
    rows,
    checked_at:new Date().toISOString()
  };
}
