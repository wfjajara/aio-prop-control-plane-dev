export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    {
      status: "ok",
      service: "aio-prop-control-plane-dev",
      sync_status_endpoint: "/api/sync-status"
    },
    { headers: { "cache-control": "no-store" } }
  );
}
