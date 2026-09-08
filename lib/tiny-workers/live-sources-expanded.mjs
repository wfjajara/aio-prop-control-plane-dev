import { createHash } from 'node:crypto';
import {
  AUTHORITY,
  EPISTEMIC_STATE,
  WORKER_STATUS,
  assertWorkerOutput
} from './contracts.mjs';

const EXPANDED_LIVE_SOURCE_PROFILES = Object.freeze({
  EXP_ACG_PAYMENT_IN: Object.freeze({
    blocker: 'payment_in',
    firm: 'Alpha Capital Group',
    url: 'https://help.alphacapitalgroup.uk/en/articles/6933849-how-long-will-it-take-to-get-my-credentials',
    source_name: 'Alpha Capital Help Center — Evaluation purchase payment methods',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['Card Payments', 'Cryptocurrency', 'PayPal']),
    claim: 'Alpha Capital Group official help content confirms card, cryptocurrency and PayPal purchase paths.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_ACG_PAYOUT_OUT: Object.freeze({
    blocker: 'payout_out',
    firm: 'Alpha Capital Group',
    url: 'https://help.alphacapitalgroup.uk/en/articles/6933755-how-do-i-get-paid-performance-fees',
    source_name: 'Alpha Capital Help Center — Performance fee payouts',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['Payment Methods', 'Rise', 'Wise', 'Bank Transfer']),
    claim: 'Alpha Capital Group official help content confirms payout methods including Rise, Wise and bank transfer.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_ACG_MATERIAL_RULE: Object.freeze({
    blocker: 'material_rule',
    firm: 'Alpha Capital Group',
    url: 'https://help.alphacapitalgroup.uk/en/articles/10102634-on-demand-performance-fee',
    source_name: 'Alpha Capital Help Center — On-Demand performance fee rule',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['On-Demand performance fee', 'Best Day Rule', 'minimum profit requirement']),
    claim: 'Alpha Capital Group official help content exposes material on-demand payout eligibility rules, including Best Day Rule and minimum-profit conditions.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_FTMO_PAYMENT_IN: Object.freeze({
    blocker: 'payment_in',
    firm: 'FTMO',
    url: 'https://ftmo.com/en/faq/what-payment-methods-are-available/',
    source_name: 'FTMO — What payment methods are available?',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['What payment methods are available?', 'bank wire transfer', 'debit/credit card', 'PayPal']),
    claim: 'FTMO official FAQ confirms multiple FTMO Challenge payment methods including bank wire, cards and PayPal.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_FTMO_PAYOUT_OUT: Object.freeze({
    blocker: 'payout_out',
    firm: 'FTMO',
    url: 'https://ftmo.com/pt/faq/como-posso-retirar-os-meus-lucros/',
    source_name: 'FTMO — Como posso retirar os meus lucros?',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['Como posso retirar os meus lucros?', 'transferência bancária', 'Visa Direct', 'Mastercard Send']),
    claim: 'FTMO official FAQ confirms reward payout methods including bank transfer, Visa Direct / Mastercard Send, Skrill and cryptocurrencies.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_FTMO_MATERIAL_RULE: Object.freeze({
    blocker: 'material_rule',
    firm: 'FTMO',
    url: 'https://ftmo.com/en/faq/why-is-there-a-fee/',
    source_name: 'FTMO — Why is there a fee?',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['Why is there a fee?', 'FTMO Challenge: 2-Step', 'refunded with your first Reward withdrawal']),
    claim: 'FTMO official FAQ exposes a material commercial rule: the 2-Step fee is refunded with the first Reward withdrawal, while the 1-Step fee is not refunded after passing.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_FINTOKEI_PAYMENT_IN: Object.freeze({
    blocker: 'payment_in',
    firm: 'Fintokei',
    url: 'https://support.fintokei.com/en/articles/7172488-how-can-i-purchase-the-challenge-plans-and-vouchers',
    source_name: 'Fintokei — Challenge and Voucher purchase methods',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['How can I purchase the Challenge plans and Vouchers?', 'Credit or Debit cards', 'Crypto transfer', 'SEPA bank transfer']),
    claim: 'Fintokei official FAQ confirms card, crypto and supported bank-transfer purchase methods.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_FINTOKEI_PAYOUT_OUT: Object.freeze({
    blocker: 'payout_out',
    firm: 'Fintokei',
    url: 'https://support.fintokei.com/en/articles/6538884-how-and-how-often-can-i-withdraw-my-performance-rewards-and-what-is-the-minimum-amount',
    source_name: 'Fintokei — Performance reward withdrawal methods',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['How and how often can I withdraw my performance rewards', 'wire transfer', 'Walletory', 'minimum of 100 EUR']),
    claim: 'Fintokei official FAQ confirms reward withdrawals via bank transfer, Walletory and supported crypto methods with stated minimums.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  }),
  EXP_FINTOKEI_MATERIAL_RULE: Object.freeze({
    blocker: 'material_rule',
    firm: 'Fintokei',
    url: 'https://support.fintokei.com/en/articles/6538884-how-and-how-often-can-i-withdraw-my-performance-rewards-and-what-is-the-minimum-amount',
    source_name: 'Fintokei — Performance reward frequency and minimum rule',
    authority: AUTHORITY.A,
    required_markers: Object.freeze(['at least 14 days', 'minimum of 100 EUR', 'SwiftTrader']),
    claim: 'Fintokei official FAQ exposes material payout-frequency and minimum-withdrawal rules, including plan-specific SwiftTrader conditions.',
    status: WORKER_STATUS.PASS,
    epistemic_state: EPISTEMIC_STATE.CONFIRMED,
    next_evidence: Object.freeze([])
  })
});

const ALLOWED_HOSTS = Object.freeze(new Set([
  'help.alphacapitalgroup.uk',
  'ftmo.com',
  'www.ftmo.com',
  'support.fintokei.com'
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
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

async function fetchProfile(profile, timeoutMs, maxRetries) {
  const parsed = new URL(profile.url);
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) throw new Error('EXPANDED_LIVE_SOURCE_NOT_ALLOWLISTED');
  const attempts = [];
  const limit = Math.max(0, Math.min(1, Number(maxRetries) || 0));
  for (let attempt = 0; attempt <= limit; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = performance.now();
    try {
      const response = await fetch(profile.url, {
        method: 'GET', redirect: 'manual', cache: 'no-store', signal: controller.signal,
        headers: { 'accept': 'text/html,text/plain;q=0.9,*/*;q=0.1', 'user-agent': 'AIO-Tiny-Workers-Blocker-Expansion/1.0' }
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
      if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
        attempts.push({ ok:false, retryable:false, status:response.status, latency_ms, reason:'UNSUPPORTED_CONTENT_TYPE', text:'' });
        break;
      }
      attempts.push({ ok:true, retryable:false, status:response.status, latency_ms, reason:null, text:(await response.text()).slice(0,750000) });
      break;
    } catch (error) {
      attempts.push({ ok:false, retryable:true, status:0, latency_ms:elapsed(started), reason:error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message || error), text:'' });
    } finally {
      clearTimeout(timer);
    }
  }
  return { final: attempts[attempts.length - 1], attempts };
}

export function isExpandedLiveProfile(profileId) {
  return Boolean(EXPANDED_LIVE_SOURCE_PROFILES[String(profileId || '')]);
}

export function publicExpandedLiveSourceProfiles() {
  return Object.entries(EXPANDED_LIVE_SOURCE_PROFILES).map(([profile_id, profile]) => ({
    profile_id, blocker: profile.blocker, firm: profile.firm, source_name: profile.source_name,
    source_url: profile.url, authority: profile.authority, expected_status: profile.status
  }));
}

export async function runExpandedLiveSourceWorker({ worker, mission, profileId }) {
  const started = performance.now();
  const profile = EXPANDED_LIVE_SOURCE_PROFILES[String(profileId || '')];
  if (!profile || profile.blocker !== worker.blocker) throw new Error('EXPANDED_LIVE_PROFILE_INVALID');
  const fetched = await fetchProfile(profile, Math.min(worker.timeout_ms || 5000, 5000), mission.budgets.max_retries);
  const result = fetched.final;
  const normalized = normalizeHtmlText(result?.text || '');
  const markerChecks = profile.required_markers.map((marker) => ({ marker, matched: normalized.includes(normalizeHtmlText(marker)) }));
  const allMarkersMatched = Boolean(result?.ok) && markerChecks.every((row) => row.matched);
  if (!allMarkersMatched) {
    return assertWorkerOutput({
      worker_id: worker.worker_id, worker_version: worker.version, worker_run_id: crypto.randomUUID(), blocker: worker.blocker,
      status: result?.ok ? WORKER_STATUS.PARTIAL : WORKER_STATUS.FAIL, epistemic_state: EPISTEMIC_STATE.UNKNOWN,
      claim: null, evidence: [], source_authority: profile.authority, contradictions: [], remaining_unknowns: [worker.blocker],
      next_evidence: [`Revalidate ${profile.source_name}; required markers were unavailable or source retrieval failed.`],
      telemetry: { latency_ms: elapsed(started), source_calls: fetched.attempts.length, retry_count: Math.max(0, fetched.attempts.length - 1), cost_units: fetched.attempts.length, evidence_count: 0, blocker_resolved: false, live_source: true, http_status: result?.status || 0, marker_checks: markerChecks, failure_reason: result?.reason || 'REQUIRED_MARKER_MISSING' }
    });
  }
  const observedAt = new Date().toISOString();
  const evidence = [{
    evidence_id: `live-exp-${bodyHash(`${profile.url}|${observedAt}|${profile.claim}`).slice(0,20)}`,
    source_url: profile.url, source_name: profile.source_name, authority: profile.authority,
    observed_at: observedAt, claim: profile.claim, http_status: result.status,
    body_sha256: bodyHash(result.text), matched_markers: markerChecks.filter((row)=>row.matched).map((row)=>row.marker)
  }];
  return assertWorkerOutput({
    worker_id: worker.worker_id, worker_version: worker.version, worker_run_id: crypto.randomUUID(), blocker: worker.blocker,
    status: profile.status, epistemic_state: profile.epistemic_state, claim: profile.claim, evidence,
    source_authority: profile.authority, contradictions: [], remaining_unknowns: [], next_evidence: [...profile.next_evidence],
    telemetry: { latency_ms: elapsed(started), source_calls: fetched.attempts.length, retry_count: Math.max(0, fetched.attempts.length - 1), cost_units: fetched.attempts.length, evidence_count: 1, blocker_resolved: true, live_source: true, http_status: result.status, marker_checks: markerChecks }
  });
}
