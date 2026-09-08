import { createHash } from 'node:crypto';
import {
  AUTHORITY,
  EPISTEMIC_STATE,
  WORKER_STATUS,
  assertWorkerOutput
} from './contracts.mjs';

const REGISTRY_SOURCE_PROFILES = Object.freeze({
  REG_ACG_LEGAL_ENTITY_UK: Object.freeze({
    blocker: 'legal_entity',
    firm: 'Alpha Capital Group',
    jurisdiction: 'GB',
    registry: 'Companies House',
    registry_id: '13719951',
    url: 'https://find-and-update.company-information.service.gov.uk/company/13719951',
    source_name: 'Companies House — ALPHA CAPITAL GROUP LIMITED',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['ALPHA CAPITAL GROUP LIMITED', 'Company number 13719951', 'Private limited Company']),
    claim: 'UK Companies House confirms ALPHA CAPITAL GROUP LIMITED, company number 13719951, as a registered private limited company.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  REG_ACG_PRIMARY_AUTHORITY_UK: Object.freeze({
    blocker: 'primary_authority',
    firm: 'Alpha Capital Group',
    jurisdiction: 'GB',
    registry: 'Companies House',
    registry_id: '13719951',
    url: 'https://find-and-update.company-information.service.gov.uk/company/13719951',
    source_name: 'Companies House — ALPHA CAPITAL GROUP LIMITED',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['ALPHA CAPITAL GROUP LIMITED', 'Company number 13719951', 'Company status', 'Active']),
    claim: 'UK Companies House is the primary public corporate authority confirming ALPHA CAPITAL GROUP LIMITED, company number 13719951, with active status.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  REG_FTMO_LEGAL_ENTITY_CZ: Object.freeze({
    blocker: 'legal_entity',
    firm: 'FTMO',
    jurisdiction: 'CZ',
    registry: 'ARES',
    registry_id: '03136752',
    url: 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/03136752',
    source_name: 'ARES — FTMO s.r.o.',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['03136752', 'FTMO s.r.o.']),
    claim: 'Czech ARES confirms FTMO s.r.o. under IČO 03136752.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  REG_FTMO_PRIMARY_AUTHORITY_CZ: Object.freeze({
    blocker: 'primary_authority',
    firm: 'FTMO',
    jurisdiction: 'CZ',
    registry: 'ARES',
    registry_id: '03136752',
    url: 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/03136752',
    source_name: 'ARES — FTMO s.r.o.',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['03136752', 'FTMO s.r.o.']),
    claim: 'Czech ARES provides primary public registry evidence for FTMO s.r.o., IČO 03136752.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  REG_FINTOKEI_LEGAL_ENTITY_CZ: Object.freeze({
    blocker: 'legal_entity',
    firm: 'Fintokei',
    jurisdiction: 'CZ',
    registry: 'ARES',
    registry_id: '09110127',
    url: 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/09110127',
    source_name: 'ARES — Fintokei a.s.',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['09110127', 'Fintokei a.s.']),
    claim: 'Czech ARES confirms Fintokei a.s. under IČO 09110127.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  REG_FINTOKEI_PRIMARY_AUTHORITY_CZ: Object.freeze({
    blocker: 'primary_authority',
    firm: 'Fintokei',
    jurisdiction: 'CZ',
    registry: 'ARES',
    registry_id: '09110127',
    url: 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/09110127',
    source_name: 'ARES — Fintokei a.s.',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['09110127', 'Fintokei a.s.']),
    claim: 'Czech ARES provides primary public registry evidence for Fintokei a.s., IČO 09110127.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  })
});

const ALLOWED_HOSTS = Object.freeze(new Set([
  'find-and-update.company-information.service.gov.uk',
  'ares.gov.cz'
]));

function elapsed(started) {
  return Number((performance.now() - started).toFixed(2));
}

function bodyHash(text) {
  return createHash('sha256').update(text).digest('hex');
}

function normalizeText(text) {
  return String(text || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

async function fetchProfile(profile, timeoutMs, maxRetries) {
  const parsed = new URL(profile.url);
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error('REGISTRY_SOURCE_NOT_ALLOWLISTED');
  }
  const attempts = [];
  const limit = Math.max(0, Math.min(1, Number(maxRetries) || 0));
  for (let attempt = 0; attempt <= limit; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = performance.now();
    try {
      const response = await fetch(profile.url, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          'accept': 'application/json,text/html,text/plain;q=0.9,*/*;q=0.1',
          'user-agent': 'AIO-Tiny-Workers-Registry-Cohort/1.0'
        }
      });
      const latency_ms = elapsed(started);
      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      if (response.status >= 300 && response.status < 400) {
        attempts.push({ ok:false, retryable:false, status:response.status, latency_ms, reason:'REDIRECT_REJECTED', text:'' });
        break;
      }
      if (!response.ok) {
        const retryable = response.status >= 500 || response.status === 429;
        attempts.push({ ok:false, retryable, status:response.status, latency_ms, reason:`HTTP_${response.status}`, text:'' });
        if (!retryable) break;
        continue;
      }
      if (!contentType.includes('application/json') && !contentType.includes('text/html') && !contentType.includes('text/plain')) {
        attempts.push({ ok:false, retryable:false, status:response.status, latency_ms, reason:'UNSUPPORTED_CONTENT_TYPE', text:'' });
        break;
      }
      attempts.push({ ok:true, retryable:false, status:response.status, latency_ms, reason:null, text:(await response.text()).slice(0,750000), content_type:contentType });
      break;
    } catch (error) {
      attempts.push({ ok:false, retryable:true, status:0, latency_ms:elapsed(started), reason:error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message || error), text:'' });
    } finally {
      clearTimeout(timer);
    }
  }
  return { final:attempts[attempts.length-1], attempts };
}

export function isRegistryLiveProfile(profileId) {
  return Boolean(REGISTRY_SOURCE_PROFILES[String(profileId || '')]);
}

export function publicRegistryLiveSourceProfiles() {
  return Object.entries(REGISTRY_SOURCE_PROFILES).map(([profile_id, profile]) => ({
    profile_id,
    blocker: profile.blocker,
    firm: profile.firm,
    jurisdiction: profile.jurisdiction,
    registry: profile.registry,
    registry_id: profile.registry_id,
    source_name: profile.source_name,
    source_url: profile.url,
    authority: profile.authority,
    expected_status: profile.status
  }));
}

export async function runRegistryLiveSourceWorker({ worker, mission, profileId }) {
  const started = performance.now();
  const profile = REGISTRY_SOURCE_PROFILES[String(profileId || '')];
  if (!profile || profile.blocker !== worker.blocker) throw new Error('REGISTRY_LIVE_PROFILE_INVALID');
  const fetched = await fetchProfile(profile, Math.min(worker.timeout_ms || 5000, 5000), mission.budgets.max_retries);
  const result = fetched.final;
  const normalized = normalizeText(result?.text || '');
  const markerChecks = profile.required_markers.map((marker) => ({ marker, matched:normalized.includes(normalizeText(marker)) }));
  const allMarkersMatched = Boolean(result?.ok) && markerChecks.every((row) => row.matched);
  if (!allMarkersMatched) {
    return assertWorkerOutput({
      worker_id:worker.worker_id,
      worker_version:worker.version,
      worker_run_id:crypto.randomUUID(),
      blocker:worker.blocker,
      status:result?.ok ? WORKER_STATUS.PARTIAL : WORKER_STATUS.FAIL,
      epistemic_state:EPISTEMIC_STATE.UNKNOWN,
      claim:null,
      evidence:[],
      source_authority:profile.authority,
      contradictions:[],
      remaining_unknowns:[worker.blocker],
      next_evidence:[`Revalidate official ${profile.registry} record for ${profile.firm}; required registry markers were unavailable or source retrieval failed.`],
      telemetry:{
        latency_ms:elapsed(started),
        source_calls:fetched.attempts.length,
        retry_count:Math.max(0,fetched.attempts.length-1),
        cost_units:fetched.attempts.length,
        evidence_count:0,
        blocker_resolved:false,
        live_source:true,
        registry_source:true,
        jurisdiction:profile.jurisdiction,
        registry:profile.registry,
        registry_id:profile.registry_id,
        http_status:result?.status || 0,
        marker_checks:markerChecks,
        failure_reason:result?.reason || 'REQUIRED_REGISTRY_MARKER_MISSING'
      }
    });
  }
  const observedAt = new Date().toISOString();
  const evidence = [{
    evidence_id:`live-reg-${bodyHash(`${profile.url}|${observedAt}|${profile.claim}`).slice(0,20)}`,
    source_url:profile.url,
    source_name:profile.source_name,
    authority:profile.authority,
    observed_at:observedAt,
    claim:profile.claim,
    http_status:result.status,
    body_sha256:bodyHash(result.text),
    matched_markers:markerChecks.filter((row)=>row.matched).map((row)=>row.marker),
    jurisdiction:profile.jurisdiction,
    registry:profile.registry,
    registry_id:profile.registry_id
  }];
  return assertWorkerOutput({
    worker_id:worker.worker_id,
    worker_version:worker.version,
    worker_run_id:crypto.randomUUID(),
    blocker:worker.blocker,
    status:profile.status,
    epistemic_state:profile.epistemic_state,
    claim:profile.claim,
    evidence,
    source_authority:profile.authority,
    contradictions:[],
    remaining_unknowns:[],
    next_evidence:[...profile.next_evidence],
    telemetry:{
      latency_ms:elapsed(started),
      source_calls:fetched.attempts.length,
      retry_count:Math.max(0,fetched.attempts.length-1),
      cost_units:fetched.attempts.length,
      evidence_count:1,
      blocker_resolved:true,
      live_source:true,
      registry_source:true,
      jurisdiction:profile.jurisdiction,
      registry:profile.registry,
      registry_id:profile.registry_id,
      http_status:result.status,
      marker_checks:markerChecks
    }
  });
}
