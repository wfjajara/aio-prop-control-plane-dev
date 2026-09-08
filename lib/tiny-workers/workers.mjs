import {
  AUTHORITY,
  EPISTEMIC_STATE,
  WORKER_STATUS,
  assertWorkerOutput
} from './contracts.mjs';
import { runLiveSourceWorker } from './live-sources.mjs';
import { isExpandedLiveProfile, runExpandedLiveSourceWorker } from './live-sources-expanded.mjs';
import { isRegistryLiveProfile, runRegistryLiveSourceWorker } from './live-sources-registry.mjs';

function nowMs() {
  return Number(performance.now().toFixed(2));
}

function normalizeEvidence(fact) {
  if (!fact || !Array.isArray(fact.evidence)) return [];
  return fact.evidence
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      source_url: item.source_url || null,
      source_name: item.source_name || null,
      authority: Object.values(AUTHORITY).includes(item.authority) ? item.authority : AUTHORITY.UNKNOWN,
      observed_at: item.observed_at || null,
      claim: item.claim || null,
      evidence_id: item.evidence_id || null
    }));
}

function ageMs(timestamp) {
  if (!timestamp) return null;
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Date.now() - parsed);
}

function evaluateFact({ worker, mission }) {
  const started = nowMs();
  const fact = mission.known_facts?.[worker.fact_key];
  const evidence = normalizeEvidence(fact);
  const freshnessMs = Number(mission.freshness_requirement?.[worker.fact_key]?.max_age_ms);
  const evidenceAges = evidence.map((item) => ageMs(item.observed_at)).filter(Number.isFinite);
  const stale = Number.isFinite(freshnessMs) && evidenceAges.length > 0 && evidenceAges.every((value) => value > freshnessMs);
  const conflicted = Boolean(fact?.conflicted) || (Array.isArray(fact?.contradictions) && fact.contradictions.length > 0);
  const hasValue = fact && Object.prototype.hasOwnProperty.call(fact, 'value') && fact.value !== null && fact.value !== '';
  const hasEvidence = evidence.length > 0;
  const authorityA = evidence.some((item) => item.authority === AUTHORITY.A);
  const authorityRequired = worker.authority_requirement === 'A_REQUIRED';

  let status = WORKER_STATUS.UNKNOWN;
  let epistemic_state = EPISTEMIC_STATE.UNKNOWN;
  let claim = null;
  let remaining_unknowns = [];
  let next_evidence = [];

  if (conflicted) {
    status = WORKER_STATUS.PARTIAL;
    epistemic_state = EPISTEMIC_STATE.CONFLICTED;
    claim = hasValue ? fact.value : null;
    remaining_unknowns.push(worker.blocker);
    next_evidence.push(`Resolve material contradiction for ${worker.blocker}.`);
  } else if (!hasValue || !hasEvidence) {
    status = WORKER_STATUS.UNKNOWN;
    epistemic_state = EPISTEMIC_STATE.UNKNOWN;
    claim = hasValue ? fact.value : null;
    remaining_unknowns.push(worker.blocker);
    next_evidence.push(`Obtain explicit evidence for ${worker.blocker}; absence of a prohibition or field is not evidence.`);
  } else if (stale) {
    status = WORKER_STATUS.PARTIAL;
    epistemic_state = EPISTEMIC_STATE.STALE;
    claim = fact.value;
    remaining_unknowns.push(worker.blocker);
    next_evidence.push(`Refresh evidence for ${worker.blocker}.`);
  } else if (authorityRequired && !authorityA) {
    status = WORKER_STATUS.PARTIAL;
    epistemic_state = EPISTEMIC_STATE.PARTIAL;
    claim = fact.value;
    remaining_unknowns.push(worker.blocker);
    next_evidence.push(`Obtain Authority-A evidence for ${worker.blocker}.`);
  } else {
    status = WORKER_STATUS.PASS;
    epistemic_state = authorityA ? EPISTEMIC_STATE.CONFIRMED : EPISTEMIC_STATE.SUPPORTED;
    claim = fact.value;
  }

  return assertWorkerOutput({
    worker_id: worker.worker_id,
    worker_version: worker.version,
    worker_run_id: crypto.randomUUID(),
    blocker: worker.blocker,
    status,
    epistemic_state,
    claim,
    evidence,
    source_authority: authorityA ? AUTHORITY.A : (evidence[0]?.authority || AUTHORITY.UNKNOWN),
    contradictions: Array.isArray(fact?.contradictions) ? fact.contradictions : [],
    remaining_unknowns,
    next_evidence,
    telemetry: {
      latency_ms: Number((nowMs() - started).toFixed(2)),
      source_calls: 0,
      retry_count: 0,
      cost_units: 1,
      evidence_count: evidence.length,
      blocker_resolved: status === WORKER_STATUS.PASS,
      live_source: false
    }
  });
}

function validateEvidencePackage({ worker, mission, priorResults }) {
  const started = nowMs();
  const invalid = priorResults.filter((result) => {
    if (!result || !result.worker_id) return true;
    if (!Array.isArray(result.evidence)) return true;
    if (result.status === WORKER_STATUS.PASS && result.evidence.length === 0) return true;
    return false;
  });
  const unresolved = priorResults.flatMap((result) => result.remaining_unknowns || []);
  const conflicted = priorResults.filter((result) => result.epistemic_state === EPISTEMIC_STATE.CONFLICTED);

  let status = WORKER_STATUS.PASS;
  let epistemic_state = EPISTEMIC_STATE.CONFIRMED;
  const next_evidence = [];

  if (invalid.length > 0) {
    status = WORKER_STATUS.FAIL;
    epistemic_state = EPISTEMIC_STATE.UNKNOWN;
    next_evidence.push('Repair invalid worker output or missing evidence binding.');
  } else if (conflicted.length > 0 || unresolved.length > 0) {
    status = WORKER_STATUS.PARTIAL;
    epistemic_state = conflicted.length > 0 ? EPISTEMIC_STATE.CONFLICTED : EPISTEMIC_STATE.PARTIAL;
    next_evidence.push(...new Set(priorResults.flatMap((result) => result.next_evidence || [])));
  }

  return assertWorkerOutput({
    worker_id: worker.worker_id,
    worker_version: worker.version,
    worker_run_id: crypto.randomUUID(),
    blocker: worker.blocker,
    status,
    epistemic_state,
    claim: status === WORKER_STATUS.PASS ? 'Evidence bindings valid.' : 'Evidence package requires additional resolution.',
    evidence: priorResults.flatMap((result) => result.evidence || []),
    source_authority: 'INTERNAL_VALIDATION',
    contradictions: conflicted.map((result) => result.blocker),
    remaining_unknowns: [...new Set(unresolved)],
    next_evidence,
    telemetry: {
      latency_ms: Number((nowMs() - started).toFixed(2)),
      source_calls: 0,
      retry_count: 0,
      cost_units: 1,
      evidence_count: priorResults.reduce((sum, result) => sum + (result.evidence?.length || 0), 0),
      blocker_resolved: status === WORKER_STATUS.PASS,
      live_source: false
    },
    mission_id: mission.mission_id
  });
}

export async function runWorker({ worker, mission, priorResults = [] }) {
  if (!worker) throw new Error('WORKER_NOT_REGISTERED');
  if (worker.blocker === '__evidence_validation__') {
    return validateEvidencePackage({ worker, mission, priorResults });
  }
  const profileId = mission.source_policy?.live_profiles?.[worker.blocker];
  if (profileId) {
    if (isRegistryLiveProfile(profileId)) {
      return runRegistryLiveSourceWorker({ worker, mission, profileId });
    }
    if (isExpandedLiveProfile(profileId)) {
      return runExpandedLiveSourceWorker({ worker, mission, profileId });
    }
    return runLiveSourceWorker({ worker, mission, profileId });
  }
  return evaluateFact({ worker, mission });
}
