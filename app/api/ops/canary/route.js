export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SLO = Object.freeze({
  availability_pct_min: 99.5,
  error_rate_pct_max: 1.0,
  p95_ms_max: 1500,
  sample_floor_for_gate: 10,
  contract: 'PRC-W1-OPS-SLO-v1'
});

const PUBLIC_HEADERS = Object.freeze({
  'cache-control':'no-store, no-cache, must-revalidate, proxy-revalidate',
  'access-control-allow-origin':'*',
  'access-control-allow-methods':'GET, OPTIONS',
  'access-control-allow-headers':'content-type'
});

function percentile(values, p) {
  if (!values.length) return null;
  const xs = [...values].sort((a,b)=>a-b);
  const idx = Math.min(xs.length - 1, Math.max(0, Math.ceil((p/100) * xs.length) - 1));
  return xs[idx];
}

async function timed(url) {
  const started = performance.now();
  try {
    const res = await fetch(url, { cache: 'no-store', headers: { 'x-aio-canary': 'prc-w1' } });
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch {}
    return { ok: res.ok, status: res.status, latency_ms: Number((performance.now()-started).toFixed(2)), data };
  } catch (error) {
    return { ok: false, status: 0, latency_ms: Number((performance.now()-started).toFixed(2)), data: { reason: String(error?.message || error) } };
  }
}

export async function GET(request) {
  const input = new URL(request.url);
  const samples = Math.max(1, Math.min(20, Number(input.searchParams.get('samples') || 10)));
  const origin = input.origin;
  const rows = [];
  for (let i=0;i<samples;i++) {
    const [health,a2] = await Promise.all([
      timed(`${origin}/api/health/live`),
      timed(`${origin}/api/a2/status`)
    ]);
    rows.push({ seq:i+1, health, a2, ok: health.ok && a2.ok && a2.data?.status === 'BACKEND_PROXY_READY' });
  }
  const endpointSamples = rows.flatMap(r=>[r.health,r.a2]);
  const success = endpointSamples.filter(x=>x.ok).length;
  const total = endpointSamples.length;
  const availability = total ? (success/total)*100 : 0;
  const errorRate = 100-availability;
  const latencies = endpointSamples.map(x=>x.latency_ms).filter(Number.isFinite);
  const p95 = percentile(latencies,95);
  const sufficient = samples >= SLO.sample_floor_for_gate;
  const pass = sufficient && availability >= SLO.availability_pct_min && errorRate <= SLO.error_rate_pct_max && p95 <= SLO.p95_ms_max && rows.every(r=>r.ok);
  const summary = {
    status: pass ? 'CANARY_PASS' : (sufficient ? 'CANARY_SLO_BREACH' : 'CANARY_SAMPLE_INSUFFICIENT'),
    fail_closed: !pass,
    samples,
    endpoint_checks: total,
    availability_pct: Number(availability.toFixed(3)),
    error_rate_pct: Number(errorRate.toFixed(3)),
    p50_ms: percentile(latencies,50),
    p95_ms: p95,
    max_ms: latencies.length ? Math.max(...latencies) : null,
    slo: SLO,
    commit_sha: process.env.VERCEL_GIT_COMMIT_SHA || null,
    deployment_id: process.env.VERCEL_DEPLOYMENT_ID || null,
    checked_at: new Date().toISOString(),
    checks: rows
  };
  if (!pass && sufficient) console.error('AIO_OPS_ALERT', JSON.stringify({ type:'SLO_BREACH', ...summary, checks: undefined }));
  else console.log('AIO_OPS_CANARY', JSON.stringify({ status: summary.status, availability_pct: summary.availability_pct, p95_ms: summary.p95_ms, commit_sha: summary.commit_sha }));
  return Response.json(summary, { status: pass ? 200 : 503, headers: PUBLIC_HEADERS });
}

export async function OPTIONS() {
  return new Response(null, { status:204, headers:PUBLIC_HEADERS });
}
