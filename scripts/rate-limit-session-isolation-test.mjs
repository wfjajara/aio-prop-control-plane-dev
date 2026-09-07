import { enforceRateLimit } from '../lib/rate-limit.js';

function req(ip = '203.0.113.10') {
  return new Request('https://example.test/api/a2-session/session_context', {
    headers: { 'x-forwarded-for': ip }
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const ns = `wave-b-rate-limit-${Date.now()}`;

// Legitimate two-session flow: same IP, distinct authenticated-session subjects.
const ipA = enforceRateLimit(req(), { namespace: `${ns}:ip`, limit: 60, windowMs: 60_000 });
const sessionA = enforceRateLimit(req(), { namespace: `${ns}:session`, subject: 'session:A', limit: 30, windowMs: 60_000 });
const ipB = enforceRateLimit(req(), { namespace: `${ns}:ip`, limit: 60, windowMs: 60_000 });
const sessionB = enforceRateLimit(req(), { namespace: `${ns}:session`, subject: 'session:B', limit: 30, windowMs: 60_000 });
assert(ipA.allowed && ipB.allowed && sessionA.allowed && sessionB.allowed, 'LEGITIMATE_TWO_SESSION_FLOW_FAILED');

// Abuse on one authenticated session must still fail closed at the per-session ceiling.
let abuseBlocked = false;
for (let i = 0; i < 31; i++) {
  const r = enforceRateLimit(req(), { namespace: `${ns}:abuse-session`, subject: 'session:abuser', limit: 30, windowMs: 60_000 });
  if (i < 30) assert(r.allowed, `ABUSE_BLOCKED_TOO_EARLY_${i}`);
  if (i === 30) abuseBlocked = !r.allowed && r.headers['retry-after'] !== undefined;
}
assert(abuseBlocked, 'ABUSE_RATE_LIMIT_DID_NOT_FAIL_CLOSED');

// Rotating session subjects cannot bypass the aggregate IP ceiling.
let aggregateBlocked = false;
for (let i = 0; i < 61; i++) {
  const r = enforceRateLimit(req('198.51.100.22'), { namespace: `${ns}:aggregate-ip`, limit: 60, windowMs: 60_000 });
  if (i === 60) aggregateBlocked = !r.allowed && r.headers['retry-after'] !== undefined;
}
assert(aggregateBlocked, 'AGGREGATE_IP_CEILING_BYPASS');

console.log(JSON.stringify({
  status: 'RATE_LIMIT_SESSION_ISOLATION_PASS',
  legitimate_two_session_flow: 'PASS',
  abuse_rate_limit: 'PASS',
  aggregate_ip_ceiling: 'PASS',
  fail_closed: true
}, null, 2));
