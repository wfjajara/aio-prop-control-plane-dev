import { CONTRACT_VERSION, DEFAULT_BUDGETS } from '../../../../lib/tiny-workers/contracts.mjs';
import { publicRegistrySnapshot } from '../../../../lib/tiny-workers/registry.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = Object.freeze({
  'cache-control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type'
});

export async function GET() {
  const workers = publicRegistrySnapshot();
  return Response.json({
    status: 'TINY_WORKERS_MVP_READY',
    contract: CONTRACT_VERSION,
    authority_policy: 'ORCHESTRATOR_ONLY',
    gate_policy: 'NO_BYPASS',
    direct_ready_now_promotion: false,
    workers_registered: workers.length,
    default_budgets: DEFAULT_BUDGETS,
    workers,
    commit_sha: process.env.VERCEL_GIT_COMMIT_SHA || null,
    deployment_id: process.env.VERCEL_DEPLOYMENT_ID || null,
    checked_at: new Date().toISOString()
  }, { status: 200, headers: HEADERS });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: HEADERS });
}
