import { runTinyWorkersPilot } from '../../../../lib/tiny-workers/pilot.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = Object.freeze({
  'cache-control':'no-store, no-cache, must-revalidate, proxy-revalidate',
  'access-control-allow-origin':'*',
  'access-control-allow-methods':'GET, OPTIONS',
  'access-control-allow-headers':'content-type'
});

export async function GET() {
  try {
    const result = await runTinyWorkersPilot();
    const status = result.status === 'TINY_WORKERS_PILOT_PASS' ? 200 : 503;
    console.log('AIO_TINY_WORKERS_PILOT', JSON.stringify({
      status:result.status,
      cases:result.dataset.case_count,
      eligible:result.dataset.eligible_for_tiny_workers_v1,
      out_of_scope:result.dataset.intentionally_out_of_scope,
      resolver_reduction_pct:result.metrics.resolver_invocations.reduction_pct,
      total_worker_reduction_pct:result.metrics.total_worker_invocations.reduction_pct,
      gate_bypass_count:result.metrics.gate_bypass_count,
      production_promoted:result.production_promoted
    }));
    return Response.json({
      ...result,
      commit_sha:process.env.VERCEL_GIT_COMMIT_SHA || null,
      deployment_id:process.env.VERCEL_DEPLOYMENT_ID || null
    }, { status, headers:HEADERS });
  } catch (error) {
    console.error('AIO_TINY_WORKERS_PILOT_ERROR', JSON.stringify({ reason:String(error?.message || error) }));
    return Response.json({
      status:'TINY_WORKERS_PILOT_FAILED',
      fail_closed:true,
      production_promoted:false,
      promotion_permitted:false,
      ready_now:null,
      reason:String(error?.message || error)
    }, { status:500, headers:HEADERS });
  }
}

export async function OPTIONS() {
  return new Response(null, { status:204, headers:HEADERS });
}
