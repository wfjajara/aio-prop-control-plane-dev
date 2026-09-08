import { runLiveSourcePilot } from '../../../../lib/tiny-workers/live-pilot.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = Object.freeze({
  'cache-control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'x-robots-tag': 'noindex'
});

export async function GET() {
  try {
    const result = await runLiveSourcePilot();
    return Response.json(result, {
      status: result.status === 'TINY_WORKERS_LIVE_SOURCE_PILOT_PASS' ? 200 : 503,
      headers: HEADERS
    });
  } catch (error) {
    return Response.json({
      status: 'TINY_WORKERS_LIVE_SOURCE_PILOT_BLOCKED',
      environment: 'PREVIEW_ONLY',
      production_promoted: false,
      gate_bypass_count: 0,
      reason: String(error?.message || error)
    }, { status: 503, headers: HEADERS });
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: HEADERS });
}
