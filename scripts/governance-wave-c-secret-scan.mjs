import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const findings = [];
const scanned = { tracked_files: 0, history_bytes: 0, build_files: 0, client_files: 0 };

const secretPatterns = [
  ['AWS_ACCESS_KEY', new RegExp('AK' + 'IA[0-9A-Z]{16}', 'g')],
  ['STRIPE_LIVE_SECRET', new RegExp('sk_' + 'live_[0-9A-Za-z]{20,}', 'g')],
  ['GITHUB_PAT', new RegExp('gh' + '[pousr]_[0-9A-Za-z]{30,}', 'g')],
  ['SLACK_TOKEN', new RegExp('xox' + '[abprs]-[0-9A-Za-z-]{20,}', 'g')],
  ['PRIVATE_KEY', new RegExp('-----BEGIN ' + '(?:RSA |EC |OPENSSH )?PRIVATE KEY-----', 'g')],
  ['DATABASE_URI_WITH_PASSWORD', new RegExp('postgres(?:ql)?://[^\\s:@/]+:[^\\s@/]{8,}@[A-Za-z0-9.-]+(?::\\d+)?/', 'g')]
];

function scanText(label, text) {
  for (const [name, regex] of secretPatterns) {
    regex.lastIndex = 0;
    if (regex.test(text)) findings.push(`${name}:${label}`);
  }
}

function readText(file) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024) return null;
    const buf = fs.readFileSync(file);
    if (buf.includes(0)) return null;
    return buf.toString('utf8');
  } catch { return null; }
}

const trackedRaw = execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 32 * 1024 * 1024 });
for (const rel of trackedRaw.toString('utf8').split('\0').filter(Boolean)) {
  const text = readText(path.join(root, rel));
  if (text == null) continue;
  scanned.tracked_files += 1;
  scanText(`tracked:${rel}`, text);
}

const history = execFileSync('git', ['log', '-p', '--all', '--no-ext-diff', '--no-renames', '--format=commit:%H'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 128 * 1024 * 1024
});
scanned.history_bytes = Buffer.byteLength(history);
scanText('git-history', history);

function walk(dir, cb) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, cb);
    else cb(full);
  }
}

walk(path.join(root, '.next'), (file) => {
  const text = readText(file);
  if (text == null) return;
  scanned.build_files += 1;
  const rel = path.relative(root, file).replaceAll('\\', '/');
  scanText(`build:${rel}`, text);
  if (rel.startsWith('.next/static/')) {
    scanned.client_files += 1;
    for (const identifier of ['DATABASE_URL', 'NEON_DATABASE_URL', 'AUTH_SECRET', 'STRIPE_SECRET_KEY']) {
      if (text.includes(identifier)) findings.push(`CLIENT_SENSITIVE_ENV_IDENTIFIER:${identifier}:${rel}`);
    }
  }
});

const unique = [...new Set(findings)];
if (unique.length) {
  console.error(JSON.stringify({ status: 'GOVERNANCE_WAVE_C_SECRET_SCAN_FAIL', findings: unique, scanned }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({
  status: 'GOVERNANCE_WAVE_C_SECRET_SCAN_PASS',
  tracked_source: 'PASS',
  git_history: 'PASS',
  build_output: 'PASS',
  client_static: 'PASS',
  scanned
}, null, 2));
