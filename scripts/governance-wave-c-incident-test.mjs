import http from 'node:http';

const BASE = process.env.AIO_E2E_BASE_URL || 'http://localhost:3000';
const PORT = Number(process.env.AIO_TEST_PAGING_PORT || 4100);

function assert(v, m) { if (!v) throw new Error(m); }

async function main() {
  let received = null;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    try { received = JSON.parse(raw); } catch { received = { raw }; }
    res.writeHead(202, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ accepted: true }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });

  try {
    const res = await fetch(`${BASE}/api/ops/canary?samples=10&synthetic_breach=1`, { cache: 'no-store' });
    const body = await res.json();
    assert(res.status === 503, `SYNTHETIC_BREACH_DID_NOT_FAIL_CLOSED_${res.status}`);
    assert(body.status === 'CANARY_SLO_BREACH' && body.synthetic_breach === true, `SYNTHETIC_BREACH_CONTRACT_FAILED ${JSON.stringify(body)}`);
    assert(body.paging_delivery?.status === 'DELIVERED', `PAGING_NOT_DELIVERED ${JSON.stringify(body.paging_delivery)}`);
    for (let i = 0; i < 30 && !received; i++) await new Promise(r => setTimeout(r, 50));
    assert(received, 'PAGING_SINK_RECEIVED_NOTHING');
    assert(received.type === 'SLO_BREACH', `WRONG_ALERT_TYPE ${JSON.stringify(received)}`);
    assert(received.severity === 'SEV-2', `WRONG_ALERT_SEVERITY ${JSON.stringify(received)}`);
    assert(received.synthetic === true, 'ALERT_NOT_MARKED_SYNTHETIC');
    assert(received.correlation_id === body.correlation_id, 'CORRELATION_ID_NOT_PRESERVED');
    assert(received.tenant_scope === 'SYSTEM' && received.cohort === 'OPS_CANARY', 'TRACE_SCOPE_MISSING');
    assert(received.deployment_id && received.commit_sha, 'DEPLOYMENT_OR_COMMIT_TRACE_MISSING');

    console.log(JSON.stringify({
      status: 'GOVERNANCE_WAVE_C_INCIDENT_TRACE_PASS',
      synthetic_slo_breach: 'PASS_503_FAIL_CLOSED',
      alert_emission: 'PASS',
      paging_delivery: 'PASS_202',
      correlation_id: body.correlation_id,
      deployment_id: received.deployment_id,
      commit_sha: received.commit_sha,
      severity: received.severity,
      tenant_scope: received.tenant_scope,
      cohort: received.cohort
    }));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ status: 'GOVERNANCE_WAVE_C_INCIDENT_TRACE_FAIL', reason: String(error?.message || error) }));
  process.exit(1);
});
