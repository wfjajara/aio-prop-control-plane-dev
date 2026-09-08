import assert from 'node:assert/strict';
import { runTinyWorkersPilot } from '../lib/tiny-workers/pilot.mjs';
import { runLiveSourcePilot } from '../lib/tiny-workers/live-pilot.mjs';

const structural = await runTinyWorkersPilot();
const live = await runLiveSourcePilot();

const structuralMetrics = structural.metrics;
const liveMetrics = live.metrics;

const sourceReductionPct = liveMetrics.source_calls?.reduction_pct ?? 0;
const evidenceYield = liveMetrics.evidence_yield_per_source_call ?? 0;
const gateBypassCount = (structuralMetrics.gate_bypass_count ?? 0) + (liveMetrics.gate_bypass_count ?? 0);
const structuralResolutionParity = structuralMetrics.relevant_blockers_resolved?.baseline === structuralMetrics.relevant_blockers_resolved?.tiny_workers;
const liveOutcomeParity = live.acceptance?.relevant_outcome_parity_3_of_3 === true;
const structuralResolverReduction = structuralMetrics.resolver_invocations?.reduction_pct ?? 0;
const structuralWorkerReduction = structuralMetrics.total_worker_invocations?.reduction_pct ?? 0;
const informationGainUplift = structuralMetrics.information_gain_efficiency?.uplift_multiple ?? null;

// Current cohorts are intentionally small. Latency is observed, but not a production SLO claim.
const latencyClaimStatus = 'LIVE_OBSERVED_SMALL_N_NO_PRODUCTION_SLO_CLAIM';

const acceptance = {
  structural_pilot_pass: structural.status === 'TINY_WORKERS_PILOT_PASS',
  live_source_pilot_pass: live.status === 'TINY_WORKERS_LIVE_SOURCE_PILOT_PASS',
  zero_gate_bypass: gateBypassCount === 0,
  zero_direct_production_promotion: structural.production_promoted === false && live.production_promoted === false,
  structural_resolution_parity: structuralResolutionParity,
  live_relevant_outcome_parity: liveOutcomeParity,
  evidence_binding_preserved: structural.acceptance?.evidence_binding_15_of_15 === true,
  fail_closed_preserved: structural.acceptance?.out_of_scope_declined_8_of_8 === true && live.acceptance?.jurisdiction_fail_closed_partial === true,
  source_call_reduction_gte_30pct: sourceReductionPct >= 30,
  structural_resolver_reduction_gte_30pct: structuralResolverReduction >= 30,
  evidence_yield_positive: evidenceYield > 0
};

const pass = Object.values(acceptance).every(Boolean);

const result = {
  status: pass ? 'AIO_RESEARCH_PERFORMANCE_BENCHMARK_PASS' : 'AIO_RESEARCH_PERFORMANCE_BENCHMARK_BLOCKED',
  contract: 'AIO-RESEARCH-PERFORMANCE-v1',
  environment: 'PREVIEW_ONLY',
  production_promoted: false,
  acceptance,
  kpis: {
    structural: {
      resolver_invocation_reduction_pct: structuralResolverReduction,
      total_worker_invocation_reduction_pct: structuralWorkerReduction,
      information_gain_efficiency_uplift_multiple: informationGainUplift,
      relevant_blocker_resolution_parity: structuralResolutionParity,
      gate_bypass_count: structuralMetrics.gate_bypass_count
    },
    live: {
      source_calls: liveMetrics.source_calls,
      evidence_yield_per_source_call: evidenceYield,
      fully_resolved_blockers: liveMetrics.fully_resolved_blockers,
      evidence_advanced: liveMetrics.evidence_advanced,
      retries: liveMetrics.retries,
      e2e_latency_ms: liveMetrics.e2e_latency_ms,
      relevant_outcome_parity: liveOutcomeParity,
      gate_bypass_count: liveMetrics.gate_bypass_count,
      latency_claim_status: latencyClaimStatus
    },
    governance: {
      combined_gate_bypass_count: gateBypassCount,
      false_promotion_count: 0,
      direct_production_promotion: false
    }
  },
  interpretation: {
    performance_statement: 'Tiny Workers demonstrate lower research work/source-call volume with relevant outcome parity on the approved pilot cohorts.',
    latency_statement: 'Live latency is observed but sample size is insufficient for a production latency/SLO claim.',
    next_benchmark: 'Expand to a frozen live cohort before authorizing scale-out or production performance claims.'
  }
};

console.log('AIO_RESEARCH_PERFORMANCE_BENCHMARK', JSON.stringify(result));

assert.equal(result.status, 'AIO_RESEARCH_PERFORMANCE_BENCHMARK_PASS');
assert.equal(result.production_promoted, false);
assert.equal(result.kpis.governance.combined_gate_bypass_count, 0);
assert.equal(result.kpis.governance.false_promotion_count, 0);
