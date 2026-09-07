import fs from 'node:fs';
import path from 'node:path';
import { enforceRateLimit } from '../lib/rate-limit.js';

const root = process.cwd();
const ignore = new Set(['node_modules', '.next', '.git']);
const findings = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignore.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|mjs|json|md|sql|yml|yaml|txt)$/.test(entry.name)) scan(full);
  }
}

const secretPatterns = [
  ['AWS_ACCESS_KEY', /AKIA[0-9A-Z]{16}/g],
  ['STRIPE_LIVE_SECRET', /sk_live_[0-9A-Za-z]{20,}/g],
  ['GITHUB_CLASSIC_PAT', /ghp_[0-9A-Za-z]{30,}/g],
  ['PRIVATE_KEY', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g]
];

function scan(file) {
  const rel = path.relative(root, file).replaceAll('\\', '/');
  const text = fs.readFileSync(file, 'utf8');
  for (const [name, regex] of secretPatterns) {
    if (regex.test(text)) findings.push(`${name}:${rel}`);
    regex.lastIndex = 0;
  }
  if (rel.startsWith('public/') && /process\.env\.|NEON_DATA_API_URL|DATABASE_URL|AUTH_SECRET/.test(text)) {
    findings.push(`PUBLIC_SECRET_REFERENCE:${rel}`);
  }
}

walk(root);

const migration = fs.readFileSync(path.join(root, 'governance/sql/rbac-public-execute-hardening-wave-b.sql'), 'utf8');
const revokeCount = (migration.match(/REVOKE EXECUTE ON FUNCTION/g) || []).length;
if (revokeCount !== 5) findings.push(`RBAC_REVOKE_COUNT:${revokeCount}`);
if (/GRANT\s+EXECUTE[\s\S]+TO\s+PUBLIC/i.test(migration)) findings.push('RBAC_PUBLIC_GRANT_PRESENT');

const nextConfig = fs.readFileSync(path.join(root, 'next.config.mjs'), 'utf8');
for (const header of ['Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy']) {
  if (!nextConfig.includes(header)) findings.push(`SECURITY_HEADER_MISSING:${header}`);
}

const req = () => new Request('https://example.test/api/auth/sign-in/email', { headers: { 'x-forwarded-for': '203.0.113.10' } });
const a = enforceRateLimit(req(), { namespace: 'wave-b-selftest', limit: 2, windowMs: 60_000 });
const b = enforceRateLimit(req(), { namespace: 'wave-b-selftest', limit: 2, windowMs: 60_000 });
const c = enforceRateLimit(req(), { namespace: 'wave-b-selftest', limit: 2, windowMs: 60_000 });
if (!a.allowed || !b.allowed || c.allowed || c.headers['retry-after'] === undefined) findings.push('RATE_LIMIT_SELFTEST_FAILED');

if (findings.length) {
  console.error(JSON.stringify({ status: 'GOVERNANCE_WAVE_B_STATIC_GATE_FAIL', findings }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({
  status: 'GOVERNANCE_WAVE_B_STATIC_GATE_PASS',
  secret_scan: 'PASS_HIGH_CONFIDENCE_PATTERNS',
  rbac_migration: 'PASS_5_PUBLIC_EXECUTE_REVOKES',
  security_headers_contract: 'PASS',
  rate_limit_selftest: 'PASS'
}, null, 2));
