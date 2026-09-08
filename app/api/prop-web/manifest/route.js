import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE_SHEET_ID = process.env.AIO_PROP_BASE_SHEET_ID || "1Ctfbr9Rk4apHUwcr7DdAUO4RCSCTLS-yZFZLUKsmVCU";
const STALE_MS = 24 * 60 * 60 * 1000;
const PAER_CONTRACT_REVISION = process.env.AIO_PAER_CONTRACT_REVISION || "PAER-20260901-BASE-BACKED-READ-ONLY";
const DECISION_RUNTIME_REVISION = process.env.AIO_DECISION_RUNTIME_REVISION || "DL-20260906-P1D-OUTCOME-READBACK-v01012";

function corsHeaders() {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type"
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders() });
}

function normalizePrivateKey(value = "") {
  return value.replace(/\\n/g, "\n");
}

function b64url(value) {
  const b = Buffer.isBuffer(value) ? value : Buffer.from(value);
  return b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function googleAccessToken() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY || "");
  if (!email || !privateKey) {
    const error = new Error("GOOGLE_CREDENTIALS_NOT_CONFIGURED");
    error.code = "GOOGLE_CREDENTIALS_NOT_CONFIGURED";
    throw error;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now - 30,
    exp: now + 3600
  }));
  const unsigned = `${header}.${claim}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), privateKey);
  const assertion = `${unsigned}.${b64url(signature)}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth-type:jwt-bearer".replace("oauth-type", "oauth-grant-type"), assertion }),
    cache: "no-store"
  });
  if (!res.ok) {
    const error = new Error(`GOOGLE_TOKEN_FAILED:${res.status}`);
    error.code = "GOOGLE_TOKEN_FAILED";
    throw error;
  }
  return (await res.json()).access_token;
}

async function googleJson(url, token) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) {
    const error = new Error(`GOOGLE_SHEETS_FAILED:${res.status}`);
    error.code = res.status === 403 ? "BASE_ACCESS_DENIED" : "GOOGLE_SHEETS_FAILED";
    throw error;
  }
  return res.json();
}

async function readRange(token, a1) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(BASE_SHEET_ID)}/values/${encodeURIComponent(a1)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`;
  const payload = await googleJson(url, token);
  return payload.values || [];
}

function table(values = []) {
  if (!values.length) return [];
  const headers = values[0].map((h) => String(h || "").trim());
  return values.slice(1).filter((r) => r.some((v) => String(v || "").trim())).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
}

function parseTrace(values = []) {
  return values.slice(1).map((r) => ({
    event_id: r[0] || "",
    timestamp: r[2] || "",
    event_code: r[7] || "",
    result: r[16] || "",
    status: r[17] || ""
  })).filter((r) => r.event_id && r.timestamp).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

function isReadback(row) {
  const code = String(row?.event_code || "").toUpperCase();
  const status = String(row?.status || "").toUpperCase();
  return code === "CANONICAL_PUBLISH_READBACK" && ["READBACK_PASS", "PASS"].includes(status);
}

function strictSummary(rows) {
  const buckets = { STRICT_RESOLVED: 0, NEAR_STRICT_1_BLOCKER: 0, TWO_BLOCKERS_REMAINING: 0, THREE_PLUS_BLOCKERS_REMAINING: 0 };
  for (const r of rows) {
    const band = String(r.distance_band || "").toUpperCase();
    if (String(r.status || "").toUpperCase() === "STRICT_RESOLVED" || Number(r.distance_to_strict) === 0) buckets.STRICT_RESOLVED += 1;
    else if (band === "NEAR_STRICT_1_BLOCKER" || Number(r.distance_to_strict) === 1) buckets.NEAR_STRICT_1_BLOCKER += 1;
    else if (band === "2_BLOCKERS_REMAINING" || Number(r.distance_to_strict) === 2) buckets.TWO_BLOCKERS_REMAINING += 1;
    else buckets.THREE_PLUS_BLOCKERS_REMAINING += 1;
  }
  return { queue_count: rows.length, resolved_count: buckets.STRICT_RESOLVED, buckets, bucket_sum: Object.values(buckets).reduce((a, b) => a + b, 0) };
}

function rankingSummary(rows) {
  const combined = rows.filter((r) => String(r.scope || "").toUpperCase() === "COMBINED_OVERALL");
  const ranks = combined.map((r) => Number(r.rank)).filter(Number.isFinite).sort((a, b) => a - b);
  const expected = Array.from({ length: ranks.length }, (_, i) => i + 1);
  const unique = new Set(ranks);
  return {
    combined_count: combined.length,
    ranks_contiguous: ranks.length > 0 && ranks.every((v, i) => v === expected[i]),
    duplicate_rank_count: ranks.length - unique.size,
    program_id_missing_count: combined.filter((r) => !r.program_id).length,
    firm_id_missing_count: combined.filter((r) => !r.firm_id).length
  };
}

function freshness(ts) {
  const ms = Date.parse(String(ts || ""));
  if (!Number.isFinite(ms)) return "UNKNOWN";
  return Date.now() - ms <= STALE_MS ? "CURRENT" : "STALE";
}

function digest(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function GET(request) {
  const checkedAt = new Date().toISOString();
  const url = new URL(request.url);
  const expectedBuild = String(url.searchParams.get("build") || "").trim() || null;
  const expectedDataVersion = String(url.searchParams.get("data") || "").trim() || null;
  try {
    const token = await googleAccessToken();
    const [traceValues, strictValues, s0Values, rankingValues, changesValues, resetValues] = await Promise.all([
      readRange(token, "'Execution_Trace_Log'!A1:R2265"),
      readRange(token, "'Strict_Resolution_Queue'!A1:AB500"),
      readRange(token, "'Final_Decision_S0_Revalidation_v1'!A1:AB50"),
      readRange(token, "'Materialized_Rankings'!A1:AZ500"),
      readRange(token, "'Recent_Material_Changes'!A1:AZ200"),
      readRange(token, "'Research_Mission_Reset_Watch_v1'!A1:T200")
    ]);

    const trace = parseTrace(traceValues);
    const strict = table(strictValues);
    const s0 = table(s0Values);
    const rankings = table(rankingValues);
    const changes = table(changesValues);
    const resetWatch = table(resetValues);
    const latestBase = trace[0] || null;
    const latestReadback = trace.find(isReadback) || null;
    const strictState = strictSummary(strict);
    const rankingState = rankingSummary(rankings);
    const s0Ready = s0.filter((r) => String(r.s0_status || "").toUpperCase() === "PASS_FRESH_S0" && String(r.decision_state || "").toUpperCase() === "READY_TO_CONSIDER");
    const orphanChanges = changes.filter((r) => !String(r.firm_id || "").trim() || !String(r.source_url || "").trim() || !String(r.verification_status || "").trim());
    const validChanges = changes.filter((r) => !orphanChanges.includes(r));
    const resetRows = resetWatch.filter((r) => String(r.firm_id || "").trim());

    const core = {
      schema_version: "AIO_PROP_CANONICAL_MANIFEST_v1",
      source_chain: ["BASE_OFICIAL", "ORCHESTRATOR", "PAER_READ_ONLY_VIEW", "DECISION_LAYER", "PROP_WEB"],
      base_revision: latestBase ? { event_id: latestBase.event_id, timestamp: latestBase.timestamp } : null,
      canonical_readback: latestReadback ? { event_id: latestReadback.event_id, timestamp: latestReadback.timestamp, status: latestReadback.status } : null,
      paer: { contract_revision: PAER_CONTRACT_REVISION, authority: "BASE_OFICIAL", mode: "READ_ONLY_VIEW" },
      decision_layer: { revision: DECISION_RUNTIME_REVISION },
      strict: strictState,
      ranking: rankingState,
      availability: {
        s0_hours: 24,
        ready_to_consider_count: s0Ready.length,
        latest_verified_at: s0Ready.map((r) => r.verified_at || r.checked_at).filter(Boolean).sort().slice(-1)[0] || null,
        latest_freshness: freshness(s0Ready.map((r) => r.verified_at || r.checked_at).filter(Boolean).sort().slice(-1)[0]),
        rows: s0Ready.map((r) => ({ rank: r.rank, firm_id: r.firm_id, firm_name: r.firm_name, program_id: r.program_id, verified_at: r.verified_at, decision_state: r.decision_state }))
      },
      recent_material_changes: { valid_count: validChanges.length, blocked_orphan_count: orphanChanges.length },
      reset_watch: { row_count: resetRows.length, rows: resetRows },
      expected_prop_web: { build_id: expectedBuild, data_version: expectedDataVersion },
      guardrails: { fail_closed: true, no_silent_rerank: true, availability_s0_not_weakened: true, orphan_actions_blocked_by_contract: true }
    };

    const internalPass = Boolean(latestBase && latestReadback) && strictState.queue_count === strictState.bucket_sum && rankingState.ranks_contiguous && rankingState.duplicate_rank_count === 0 && rankingState.firm_id_missing_count === 0 && rankingState.program_id_missing_count === 0;
    const manifestId = `AIOPROP-CM1-${digest(core).slice(0, 16).toUpperCase()}`;
    return json({ ...core, manifest_id: manifestId, status: internalPass ? "MANIFEST_READBACK_PASS" : "MANIFEST_HOLD", checked_at: checkedAt, source: "GOOGLE_SHEETS_SERVER_SIDE_READ_ONLY" }, internalPass ? 200 : 409);
  } catch (error) {
    return json({ schema_version: "AIO_PROP_CANONICAL_MANIFEST_v1", status: "STATUS_UNAVAILABLE", reason: error?.code || "CANONICAL_MANIFEST_ERROR", checked_at: checkedAt, fail_closed: true }, 503);
  }
}
