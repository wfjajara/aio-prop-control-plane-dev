import crypto from 'node:crypto';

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

async function deliverAlert(event) {
  const url = process.env.AIO_ALERT_WEBHOOK_URL;
  if (!url) return { status: 'NOT_CONFIGURED' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-aio-alert-contract': 'wave-c-v1' },
      body: JSON.stringify(event),
      signal: controller.signal,
      cache: 'no-store'
    });
    return { status: res.ok ? 'DELIVERED' : 'FAILED', http_status: res.status };
  } catch (error) {
    return { status: 'FAILED', reason: String(error?.message || error) };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request) {
  const input = new URL(request.url);
  const syntheticRequested = input.searchParams.get('synthetic_breach') === '1';
  const syntheticAllowed = process.env.AIO_GOVERNANCE_TEST_MODE === '1';
  if (syntheticRequested && !syntheticAllowed) {
    return Response.json({ status:'SYNTHETIC_BREACH_DISABLED', fail_closed:true }, { status:403, headers:PUBLIC_HEADERS });
  }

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
  const measuredPass = sufficient && availability >= SLO.availability_pct_min && errorRate <= SLO.error_rate_pct_max && p95 <= SLO.p95_ms_max && rows.every(r=>r.ok);
  const pass = measuredPass && !syntheticRequested;
  const correlationId = crypto.randomUUID();
  const summary = {
    status: pass ? 'CANARY_PASS' : (sufficient ? 'CANARY_SLO_BREACH' : 'CANARY_SAMPLE_INSUFFICIENT'),
    fail_closed: !pass,
    synthetic_breach: syntheticRequested,
    samples,
    endpoint_checks: total,
    availability_pct: Number(availability.toFixed(3)),
    error_rate_pct: Number(errorRate.toFixed(3)),
    p50_ms: percentile(latencies,50),
    p95_ms: p95,
    max_ms: latencies.length ? Math.max(...latencies) : null,
    slo: SLO,
    correlation_id: correlationId,
    commit_sha: process.env.VERCEL_GIT_COMMIT_SHA || process.env.AIO_COMMIT_SHA || process.env.GITHUB_SHA || null,
    deployment_id: process.env.VERCEL_DEPLOYMENT_ID || 'LOCAL_PRODUCTION_EQUIVALENT',
    checked_at: new Date().toISOString(),
    checks: rows
  };

  if (!pass && sufficient) {
    const event = {
      type: 'SLO_BREACH',
      severity: 'SEV-2',
      correlation_id: correlationId,
      deployment_id: summary.deployment_id,
      commit_sha: summary.commit_sha,
      tenant_scope: 'SYSTEM',
      cohort: 'OPS_CANARY',
      source: 'OPS_CANARY',
      synthetic: syntheticRequested,
      status: summary.status,
      availability_pct: summary.availability_pct,
      error_rate_pct: summary.error_rate_pct,
      p95_ms: summary.p95_ms,
      contract: SLO.contract,
      checked_at: summary.checked_at
    };
    console.error('AIO_OPS_ALERT', JSON.stringify(event));
    summary.paging_delivery = await deliverAlert(event);
  } else {
    console.log('AIO_OPS_CANARY', JSON.stringify({ status: summary.status, availability_pct: summary.availability_pct, p95_ms: summary.p95_ms, commit_sha: summary.commit_sha, correlation_id: correlationId }));
  }
  return Response.json(summary, { status: pass ? 200 : 503, headers: PUBLIC_HEADERS });
}

export async function OPTIONS() {
  return new Response(null, { status:204, headers:PUBLIC_HEADERS });
}
