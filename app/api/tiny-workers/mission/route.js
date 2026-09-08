import { executeMission } from '../../../../lib/tiny-workers/orchestrator.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = Object.freeze({
  'cache-control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type'
});

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({
      status: 'INVALID_REQUEST',
      fail_closed: true,
      reason: 'Expected a JSON mission envelope.'
    }, { status: 400, headers: HEADERS });
  }

  try {
    const trace = await executeMission(body || {});
    const status = trace.telemetry.latency_budget_breached ? 503 : 200;
    return Response.json({
      status: status === 200 ? 'MISSION_CLOSED' : 'MISSION_BUDGET_BREACH',
      fail_closed: true,
      trace
    }, { status, headers: HEADERS });
  } catch (error) {
    console.error('AIO_TINY_WORKERS_ERROR', JSON.stringify({
      reason: String(error?.message || error)
    }));
    return Response.json({
      status: 'MISSION_FAILED',
      fail_closed: true,
      promotion_permitted: false,
      ready_now: null,
      reason: String(error?.message || error)
    }, { status: 500, headers: HEADERS });
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: HEADERS });
}
