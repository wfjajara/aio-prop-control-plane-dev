import fs from 'node:fs';

const files = [
  'app/api/a2/[resource]/route.js',
  'app/api/a2-session/[resource]/route.js'
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  assert(src.includes('DEFAULT_PAGE_LIMIT = 100'), `${file}: missing default page limit`);
  assert(src.includes('MAX_PAGE_LIMIT = 200'), `${file}: missing max page limit`);
  assert(src.includes('paginatedSearch'), `${file}: missing pagination normalizer`);
  assert(/Math\.min\(raw, MAX_PAGE_LIMIT\)/.test(src), `${file}: missing max clamp`);
  const upstreamFetches = [...src.matchAll(/await fetch\(/g)].length;
  assert(upstreamFetches <= 2, `${file}: unexpected upstream fetch fanout (${upstreamFetches})`);
  assert(!/for\s*\([^)]*\)\s*\{[^}]*await fetch\(/s.test(src), `${file}: fetch inside for-loop suggests N+1`);
  assert(!/\.map\s*\([^)]*=>[^;]*fetch\(/s.test(src), `${file}: fetch inside map suggests N+1`);
}

console.log(JSON.stringify({
  status: 'GOVERNANCE_WAVE_D_PAGINATION_N_PLUS_ONE_PASS',
  mandatory_default_limit: 100,
  maximum_limit: 200,
  route_count: files.length,
  n_plus_one_static_guard: 'PASS',
  production_mutation: false
}, null, 2));
