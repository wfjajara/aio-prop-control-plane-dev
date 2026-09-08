import {
  CONTRACT_VERSION,
  WORKER_STATUS,
  canonicalGatePacket,
  createMissionEnvelope
} from './contracts.mjs';
import {
  WORKER_REGISTRY,
  getWorkerForBlocker
} from './registry.mjs';
import { runWorker } from './workers.mjs';

const RESOLVER_BLOCKERS = WORKER_REGISTRY
  .filter((worker) => worker.blocker !== '__evidence_validation__')
  .map((worker) => worker.blocker);

const EVIDENCE_VALIDATOR = getWorkerForBlocker('__evidence_validation__');

function elapsed(started) {
  return Number((performance.now() - started).toFixed(2));
}

async function runInChunks(items, concurrency, fn) {
  const results = [];
  for (let index = 0; index < items.length; index += concurrency) {
    const chunk = items.slice(index, index + concurrency);
    const rows = await Promise.all(chunk.map(fn));
    results.push(...rows);
  }
  return results;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export async function executeMission(input = {}) {
  const missionStarted = performance.now();
  const mission = createMissionEnvelope(input);
  const requestedBlockers = mission.blockers.length ? mission.blockers : RESOLVER_BLOCKERS;
  const registered = [];
  const unregistered = [];

  for (const blocker of requestedBlockers) {
    const worker = getWorkerForBlocker(blocker);
    if (!worker || blocker === '__evidence_validation__') unregistered.push(blocker);
    else registered.push({ blocker, worker });
  }

  // Reserve one slot for evidence validation so mission outputs are always checked.
  const resolverCapacity = Math.max(0, mission.budgets.max_workers - 1);
  const selected = registered.slice(0, resolverCapacity);
  const deferredByBudget = registered.slice(resolverCapacity).map((row) => row.blocker);

  const workerResults = await runInChunks(
    selected,
    mission.budgets.max_parallel,
    async ({ worker }) => runWorker({ worker, mission })
  );

  const evidenceValidation = await runWorker({
    worker: EVIDENCE_VALIDATOR,
    mission,
    priorResults: workerResults
  });

  const resultByBlocker = Object.fromEntries(workerResults.map((result) => [result.blocker, result]));
  const unresolvedFromWorkers = requestedBlockers.filter((blocker) => {
    const result = resultByBlocker[blocker];
    return !result || result.status !== WORKER_STATUS.PASS;
  });
  const unresolvedBlockers = unique([
    ...unresolvedFromWorkers,
    ...unregistered,
    ...deferredByBudget,
    ...(evidenceValidation.remaining_unknowns || [])
  ]);

  const jurisdiction = resultByBlocker.jurisdiction_access;
  const hardStop = Boolean(
    jurisdiction?.status === WORKER_STATUS.PASS &&
    String(jurisdiction.claim || '').toUpperCase() === 'RESTRICTED'
  );

  const resolvedCount = requestedBlockers.filter((blocker) => resultByBlocker[blocker]?.status === WORKER_STATUS.PASS).length;
  const latencyMs = elapsed(missionStarted);
  const budgetBreached = latencyMs > mission.budgets.latency_budget_ms;
  const nextEvidence = unique([
    ...workerResults.flatMap((result) => result.next_evidence || []),
    ...evidenceValidation.next_evidence,
    ...unregistered.map((blocker) => `Register an approved worker for unsupported blocker: ${blocker}.`),
    ...deferredByBudget.map((blocker) => `Increase mission worker budget or route ${blocker} in a follow-up mission.`)
  ]);

  const gatePacket = canonicalGatePacket({
    mission,
    worker_results: workerResults,
    unresolved_blockers: unresolvedBlockers,
    evidence_validation: evidenceValidation,
    hard_stop: hardStop
  });

  const trace = {
    contract: CONTRACT_VERSION,
    mission_id: mission.mission_id,
    objective: mission.objective,
    target: mission.target,
    initial_blockers: requestedBlockers,
    workers_selected: selected.map(({ worker }) => worker.worker_id),
    workers_deferred_by_budget: deferredByBudget,
    unregistered_blockers: unregistered,
    worker_results: workerResults,
    evidence_validation: evidenceValidation,
    unresolved_blockers: unresolvedBlockers,
    next_evidence: nextEvidence,
    eligibility_distance: {
      before: requestedBlockers.length,
      after: unresolvedBlockers.length,
      delta: requestedBlockers.length - unresolvedBlockers.length
    },
    telemetry: {
      latency_ms: latencyMs,
      latency_budget_ms: mission.budgets.latency_budget_ms,
      latency_budget_breached: budgetBreached,
      workers_run: workerResults.length + 1,
      resolver_workers_run: workerResults.length,
      evidence_validator_run: true,
      max_parallel: mission.budgets.max_parallel,
      source_calls: workerResults.reduce((sum, result) => sum + (result.telemetry?.source_calls || 0), 0),
      cost_units: workerResults.reduce((sum, result) => sum + (result.telemetry?.cost_units || 0), 0) + (evidenceValidation.telemetry?.cost_units || 0),
      evidence_count: workerResults.reduce((sum, result) => sum + (result.evidence?.length || 0), 0),
      blockers_resolved: resolvedCount,
      resolved_blocker_rate: requestedBlockers.length ? Number((resolvedCount / requestedBlockers.length).toFixed(4)) : 0
    },
    gate_packet: gatePacket,
    closed_at: new Date().toISOString()
  };

  console.log('AIO_TINY_WORKERS_MISSION', JSON.stringify({
    mission_id: trace.mission_id,
    initial_blockers: trace.initial_blockers.length,
    unresolved_blockers: trace.unresolved_blockers.length,
    workers_run: trace.telemetry.workers_run,
    latency_ms: trace.telemetry.latency_ms,
    hard_stop: trace.gate_packet.hard_stop,
    promotion_permitted: trace.gate_packet.promotion_permitted
  }));

  return trace;
}
