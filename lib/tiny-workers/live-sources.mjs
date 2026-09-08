import { createHash } from 'node:crypto';
import {
  AUTHORITY,
  EPISTEMIC_STATE,
  WORKER_STATUS,
  assertWorkerOutput
} from './contracts.mjs';

const LIVE_SOURCE_PROFILES = Object.freeze({
  ACG_COMPANIES_HOUSE_13719951: Object.freeze({
    blocker: 'primary_authority',
    firm: 'Alpha Capital Group',
    url: 'https://find-and-update.company-information.service.gov.uk/company/13719951',
    source_name: 'Companies House — ALPHA CAPITAL GROUP LIMITED',
    authority: AUTHORITY.A,
    required_markers: Object.freeze([
      'ALPHA CAPITAL GROUP LIMITED',
      'Company number 13719951',
      'Company status',
      'Active'
    ]),
    claim: 'Companies House live record confirms ALPHA CAPITAL GROUP LIMITED, company number 13719951, with active status.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  ACG_COUNTRY_LIMITATIONS: Object.freeze({
    blocker: 'jurisdiction_access',
    firm: 'Alpha Capital Group',
    url: 'https://help.alphacapitalgroup.uk/en/articles/8775575-countries-with-limitations',
    source_name: 'Alpha Capital Help Center — Countries with limitations',
    authority: AUTHORITY.A,
    required_markers: Object.freeze([
      'Countries with limitations',
      'does not provide services',
      'following countries'
    ]),
    claim: 'The live official restrictions policy was retrieved and contains an explicit restricted-jurisdictions list.',
    status: WORKER_STATUS.PARTIAL,
    epistemic_state: EPISTEMIC_STATE.SUPPORTED,
    next_evidence: Object.freeze([
      'Do not infer Brazil eligibility from absence in the restricted-country list; obtain an explicit Brazil-specific availability signal or successful governed checkout evidence before closing jurisdiction_access.'
    ])
  }),
  ACG_PRODUCT_CHECKOUT: Object.freeze({
    blocker: 'program_availability',
    firm: 'Alpha Capital Group',
    url: 'https://alphacapitalgroup.uk/product',
    source_name: 'Alpha Capital — Product / Evaluation checkout surface',
    authority: AUTHORITY.A,
    required_markers: Object.freeze([
      'Choose Your Evaluation',
      'Start your Evaluation',
      'Payment Method',
      'Proceed to Payment'
    ]),
    claim: 'The live official product surface exposes evaluation selection and a payment-flow UI.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  FTMO_COUNTRY_ACCESS: Object.freeze({
    blocker: 'jurisdiction_access',
    firm: 'FTMO',
    url: 'https://ftmo.com/en/faq/who-can-join-ftmo/',
    source_name: 'FTMO — Who can join FTMO?',
    authority: AUTHORITY.A,
    required_markers: Object.freeze([
      'Who can join FTMO?',
      'does not provide services',
      'Afghanistan'
    ]),
    claim: 'The live official FTMO eligibility FAQ exposes the current restricted-country policy.',
    status: WORKER_STATUS.PARTIAL,
    epistemic_state: EPISTEMIC_STATE.SUPPORTED,
    next_evidence: Object.freeze([
      'Do not infer Brazil eligibility solely from absence in the restricted-country list; obtain an explicit Brazil-specific availability signal or successful governed checkout evidence before closing jurisdiction_access.'
    ])
  }),
  FTMO_PROGRAM_AVAILABILITY: Object.freeze({
    blocker: 'program_availability',
    firm: 'FTMO',
    url: 'https://ftmo.com/en/how-it-works/',
    source_name: 'FTMO — How it works / Challenge surface',
    authority: AUTHORITY.A,
    required_markers: Object.freeze([
      'Choose Your FTMO Challenge Size',
      'Start Your FTMO Challenge Today',
      'FTMO Challenge'
    ]),
    claim: 'The live official FTMO product surface exposes currently offered FTMO Challenge programs.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  FINTOKEI_COUNTRY_ACCESS: Object.freeze({
    blocker: 'jurisdiction_access',
    firm: 'Fintokei',
    url: 'https://support.fintokei.com/en/articles/6538820-who-can-join-fintokei',
    source_name: 'Fintokei — Who can join Fintokei',
    authority: AUTHORITY.A,
    required_markers: Object.freeze([
      'Who can join Fintokei',
      'Countries we currently cannot serve',
      'We do not currently provide our services'
    ]),
    claim: 'The live official Fintokei eligibility FAQ exposes current restricted and purchase-limited jurisdictions.',
    status: WORKER_STATUS.PARTIAL,
    epistemic_state: EPISTEMIC_STATE.SUPPORTED,
    next_evidence: Object.freeze([
      'Do not infer Brazil eligibility solely from absence in the restricted-country list; obtain an explicit Brazil-specific availability signal or successful governed checkout evidence before closing jurisdiction_access.'
    ])
  }),
  FINTOKEI_PROGRAM_AVAILABILITY: Object.freeze({
    blocker: 'program_availability',
    firm: 'Fintokei',
    url: 'https://www.fintokei.com/swifttrader',
    source_name: 'Fintokei — SwiftTrader program surface',
    authority: AUTHORITY.A,
    required_markers: Object.freeze([
      'SwiftTrader',
      'Choose your one-step SwiftTrader plan',
      'Enter the challenge'
    ]),
    claim: 'The live official Fintokei SwiftTrader surface exposes an active one-step evaluation program.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  })
});

const ALLOWED_HOSTS = Object.freeze(new Set([
  'find-and-update.company-information.service.gov.uk',
  'help.alphacapitalgroup.uk',
  'alphacapitalgroup.uk',
  'ftmo.com',
  'www.ftmo.com',
  'support.fintokei.com',
  'www.fintokei.com',
  'fintokei.com'
]));

function elapsed(started) {
  return Number((performance.now() - started).toFixed(2));
}

function bodyHash(text) {
  return createHash('sha256').update(text).digest('hex');
}

function normalizeHtmlText(text) {
  return String(text || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function assertProfileSafe(profile) {
  const parsed = new URL(profile.url);
  if (parsed.protocol !== 'https:') throw new Error('LIVE_SOURCE_HTTPS_REQUIRED');
  if (!ALLOWED_HOSTS.has(parsed.hostname)) throw new Error('LIVE_SOURCE_HOST_NOT_ALLOWLISTED');
  return parsed;
}

async function fetchOnce(profile, timeoutMs) {
  assertProfileSafe(profile);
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
        'accept': 'text/html,text/plain;q=0.9,*/*;q=0.1',
        'user-agent': 'AIO-Tiny-Workers-Live-Pilot/1.0 (+evidence-validation)'
      }
    });
    const latency_ms = elapsed(started);
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (response.status >= 300 && response.status < 400) {
      return { ok: false, retryable: false, status: response.status, latency_ms, reason: 'REDIRECT_REJECTED', text: '', content_type: contentType };
    }
    if (!response.ok) {
      return { ok: false, retryable: response.status >= 500 || response.status === 429, status: response.status, latency_ms, reason: `HTTP_${response.status}`, text: '', content_type: contentType };
    }
    if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
      return { ok: false, retryable: false, status: response.status, latency_ms, reason: 'UNSUPPORTED_CONTENT_TYPE', text: '', content_type: contentType };
    }
    const text = (await response.text()).slice(0, 750000);
    return { ok: true, retryable: false, status: response.status, latency_ms, reason: null, text, content_type: contentType };
  } catch (error) {
    const latency_ms = elapsed(started);
    const aborted = error?.name === 'AbortError';
    return { ok: false, retryable: true, status: 0, latency_ms, reason: aborted ? 'TIMEOUT' : String(error?.message || error), text: '', content_type: '' };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithRetry(profile, { timeout_ms = 5000, max_retries = 1 } = {}) {
  const attempts = [];
  const limit = Math.max(0, Math.min(1, Number(max_retries) || 0));
  for (let attempt = 0; attempt <= limit; attempt += 1) {
    const result = await fetchOnce(profile, timeout_ms);
    attempts.push(result);
    if (result.ok || !result.retryable) break;
  }
  return { final: attempts[attempts.length - 1], attempts };
}

export function getLiveSourceProfile(profileId) {
  return LIVE_SOURCE_PROFILES[String(profileId || '')] || null;
}

export function publicLiveSourceProfiles() {
  return Object.entries(LIVE_SOURCE_PROFILES).map(([profile_id, profile]) => ({
    profile_id,
    blocker: profile.blocker,
    firm: profile.firm || null,
    source_name: profile.source_name,
    source_url: profile.url,
    authority: profile.authority,
    expected_status: profile.status
  }));
}

export async function runLiveSourceWorker({ worker, mission, profileId }) {
  const started = performance.now();
  const profile = getLiveSourceProfile(profileId);
  if (!profile || profile.blocker !== worker.blocker) {
    return assertWorkerOutput({
      worker_id: worker.worker_id,
      worker_version: worker.version,
      worker_run_id: crypto.randomUUID(),
      blocker: worker.blocker,
      status: WORKER_STATUS.UNKNOWN,
      epistemic_state: EPISTEMIC_STATE.UNKNOWN,
      claim: null,
      evidence: [],
      source_authority: AUTHORITY.UNKNOWN,
      contradictions: [],
      remaining_unknowns: [worker.blocker],
      next_evidence: [`Use an approved live-source profile for ${worker.blocker}.`],
      telemetry: {
        latency_ms: elapsed(started),
        source_calls: 0,
        retry_count: 0,
        cost_units: 1,
        evidence_count: 0,
        blocker_resolved: false,
        live_source: true,
        failure_reason: 'LIVE_SOURCE_PROFILE_INVALID'
      }
    });
  }

  const fetched = await fetchWithRetry(profile, {
    timeout_ms: Math.min(worker.timeout_ms || 5000, 5000),
    max_retries: mission.budgets.max_retries
  });
  const result = fetched.final;
  const normalizedBody = normalizeHtmlText(result.text);
  const markerChecks = profile.required_markers.map((marker) => ({
    marker,
    matched: normalizedBody.includes(normalizeHtmlText(marker))
  }));
  const allMarkersMatched = result.ok && markerChecks.every((row) => row.matched);
  const observedAt = new Date().toISOString();

  if (!allMarkersMatched) {
    return assertWorkerOutput({
      worker_id: worker.worker_id,
      worker_version: worker.version,
      worker_run_id: crypto.randomUUID(),
      blocker: worker.blocker,
      status: result.ok ? WORKER_STATUS.PARTIAL : WORKER_STATUS.FAIL,
      epistemic_state: EPISTEMIC_STATE.UNKNOWN,
      claim: null,
      evidence: [],
      source_authority: profile.authority,
      contradictions: [],
      remaining_unknowns: [worker.blocker],
      next_evidence: [`Revalidate live source ${profile.source_name}; required markers were unavailable or the source could not be retrieved.`],
      telemetry: {
        latency_ms: elapsed(started),
        source_calls: fetched.attempts.length,
        retry_count: Math.max(0, fetched.attempts.length - 1),
        cost_units: fetched.attempts.length,
        evidence_count: 0,
        blocker_resolved: false,
        live_source: true,
        http_status: result.status,
        source_latency_ms: fetched.attempts.reduce((sum, row) => sum + row.latency_ms, 0),
        marker_checks: markerChecks,
        failure_reason: result.reason || 'REQUIRED_MARKER_MISSING'
      }
    });
  }

  const evidence = [{
    evidence_id: `live-${bodyHash(`${profile.url}|${observedAt}|${profile.claim}`).slice(0, 20)}`,
    source_url: profile.url,
    source_name: profile.source_name,
    authority: profile.authority,
    observed_at: observedAt,
    claim: profile.claim,
    http_status: result.status,
    body_sha256: bodyHash(result.text),
    matched_markers: markerChecks.filter((row) => row.matched).map((row) => row.marker)
  }];

  const remainingUnknowns = profile.status === WORKER_STATUS.PASS ? [] : [worker.blocker];
  return assertWorkerOutput({
    worker_id: worker.worker_id,
    worker_version: worker.version,
    worker_run_id: crypto.randomUUID(),
    blocker: worker.blocker,
    status: profile.status,
    epistemic_state: profile.epistemic_state,
    claim: profile.claim,
    evidence,
    source_authority: profile.authority,
    contradictions: [],
    remaining_unknowns: remainingUnknowns,
    next_evidence: [...profile.next_evidence],
    telemetry: {
      latency_ms: elapsed(started),
      source_calls: fetched.attempts.length,
      retry_count: Math.max(0, fetched.attempts.length - 1),
      cost_units: fetched.attempts.length,
      evidence_count: evidence.length,
      blocker_resolved: profile.status === WORKER_STATUS.PASS,
      live_source: true,
      http_status: result.status,
      source_latency_ms: fetched.attempts.reduce((sum, row) => sum + row.latency_ms, 0),
      marker_checks: markerChecks
    }
  });
}
