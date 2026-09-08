import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STALE_MS = 24 * 60 * 60 * 1000;
const PAER_CONTRACT_REVISION = process.env.AIO_PAER_CONTRACT_REVISION || "PAER-20260901-BASE-BACKED-READ-ONLY";
const DECISION_RUNTIME_REVISION = process.env.AIO_DECISION_RUNTIME_REVISION || "DL-20260906-P1D-OUTCOME-READBACK-v01012";

const BRIDGE_RANGE_KEYS = [
  "trace",
  "firms",
  "strict",
  "sources",
  "availability",
  "eus",
  "rankings",
  "changes",
  "s0",
  "reset"
];

function headers() {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type"
  };
}
function json(body, status = 200) { return new Response(JSON.stringify(body), { status, headers: headers() }); }
function digest(v) { return crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex"); }

async function bridgeReadRanges() {
  const bridgeUrl = String(process.env.AIO_PROP_APPS_SCRIPT_URL || "").trim();
  const bridgeSecret = String(process.env.AIO_PROP_APPS_SCRIPT_SECRET || "");
  if (!bridgeUrl || !bridgeSecret) {
    const e = new Error("APPS_SCRIPT_BRIDGE_NOT_CONFIGURED");
    e.code = "APPS_SCRIPT_BRIDGE_NOT_CONFIGURED";
    throw e;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(bridgeUrl);
  } catch {
    const e = new Error("APPS_SCRIPT_BRIDGE_URL_INVALID");
    e.code = "APPS_SCRIPT_BRIDGE_URL_INVALID";
    throw e;
  }
  if (parsedUrl.protocol !== "https:" || !/\.google\.com$/i.test(parsedUrl.hostname)) {
    const e = new Error("APPS_SCRIPT_BRIDGE_URL_NOT_GOOGLE");
    e.code = "APPS_SCRIPT_BRIDGE_URL_NOT_GOOGLE";
    throw e;
  }

  const res = await fetch(bridgeUrl, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      secret: bridgeSecret,
      action: "read_manifest_ranges",
      range_keys: BRIDGE_RANGE_KEYS
    }),
    cache: "no-store",
    redirect: "follow"
  });

  let body;
  try {
    body = await res.json();
  } catch {
    const e = new Error(`APPS_SCRIPT_BRIDGE_INVALID_JSON:${res.status}`);
    e.code = "APPS_SCRIPT_BRIDGE_INVALID_JSON";
    throw e;
  }

  if (!res.ok) {
    const e = new Error(`APPS_SCRIPT_BRIDGE_HTTP_FAILED:${res.status}`);
    e.code = "APPS_SCRIPT_BRIDGE_HTTP_FAILED";
    throw e;
  }
  if (body?.status === "UNAUTHORIZED") {
    const e = new Error("APPS_SCRIPT_BRIDGE_UNAUTHORIZED");
    e.code = "APPS_SCRIPT_BRIDGE_UNAUTHORIZED";
    throw e;
  }
  if (body?.status !== "BRIDGE_READ_PASS") {
    const e = new Error(`APPS_SCRIPT_BRIDGE_NOT_READY:${body?.status || "UNKNOWN"}`);
    e.code = "APPS_SCRIPT_BRIDGE_NOT_READY";
    throw e;
  }
  if (!body?.ranges || typeof body.ranges !== "object") {
    const e = new Error("APPS_SCRIPT_BRIDGE_RANGES_MISSING");
    e.code = "APPS_SCRIPT_BRIDGE_RANGES_MISSING";
    throw e;
  }

  for (const key of BRIDGE_RANGE_KEYS) {
    if (!Array.isArray(body.ranges[key])) {
      const e = new Error(`APPS_SCRIPT_BRIDGE_RANGE_MISSING:${key}`);
      e.code = "APPS_SCRIPT_BRIDGE_RANGE_MISSING";
      throw e;
    }
  }

  return {
    ranges: body.ranges,
    bridge: {
      manifest_version: body.manifest_version || null,
      spreadsheet_name: body.spreadsheet_name || null,
      checked_at: body.checked_at || null
    }
  };
}

function table(values = []) {
  if (!values.length) return [];
  const hs = values[0].map(h => String(h || "").trim());
  return values.slice(1).filter(r => r.some(v => String(v || "").trim())).map(r => Object.fromEntries(hs.map((h,i) => [h, r[i] ?? ""])));
}
function oneColCount(values = []) { return Math.max(0, values.filter((r,i) => i === 0 || String(r?.[0] || "").trim()).length - 1); }
function parseTrace(values = []) {
  return values.slice(1).map(r => ({ event_id:r[0]||"", timestamp:r[2]||"", run_id:r[3]||"", routine_code:r[5]||"", engine:r[6]||"", event_code:r[7]||"", entity_id:r[9]||"", result:r[16]||"", status:r[17]||"" }))
    .filter(r => r.event_id && r.timestamp).sort((a,b) => Date.parse(b.timestamp)-Date.parse(a.timestamp));
}
function isPropWebReadback(r) {
  if (!r) return false;
  const routine = String(r.routine_code || "").toUpperCase();
  const code = String(r.event_code || "").toUpperCase();
  const status = String(r.status || "").toUpperCase();
  return status === "PASS" && ((routine === "PROP_WEB_AUTO_SYNC_V1" && code === "READBACK_RESULT") || code === "CANONICAL_PUBLISH_READBACK");
}
function readbackExpected(result = "") {
  const text = String(result);
  const grab = (key) => { const m = text.match(new RegExp(`${key}=(\\d+)`, "i")); return m ? Number(m[1]) : null; };
  const dm = text.match(/(DATA-\d{8}-[A-Z0-9-]+-v\d+)/i);
  const sha = text.match(/SHA-256\s+([a-f0-9]{64})/i);
  return { firms:grab("firms"), strict:grab("strict"), sources:grab("sources"), availability:grab("availability"), eus:grab("EUS"), rankings:grab("rankings"), data_version:dm?.[1] || null, artifact_sha256:sha?.[1] || null };
}
function strictSummary(rows) {
  const b = { STRICT_RESOLVED:0, NEAR_STRICT_1_BLOCKER:0, TWO_BLOCKERS_REMAINING:0, THREE_PLUS_BLOCKERS_REMAINING:0 };
  for (const r of rows) {
    const d = Number(r.distance_to_strict), band = String(r.distance_band || "").toUpperCase(), st = String(r.status || "").toUpperCase();
    if (st === "STRICT_RESOLVED" || d === 0) b.STRICT_RESOLVED++;
    else if (band === "NEAR_STRICT_1_BLOCKER" || d === 1) b.NEAR_STRICT_1_BLOCKER++;
    else if (band === "2_BLOCKERS_REMAINING" || d === 2) b.TWO_BLOCKERS_REMAINING++;
    else b.THREE_PLUS_BLOCKERS_REMAINING++;
  }
  return { queue_count:rows.length, resolved_count:b.STRICT_RESOLVED, buckets:b, bucket_sum:Object.values(b).reduce((a,n)=>a+n,0) };
}
function rankingSummary(rows) {
  const c = rows.filter(r => String(r.scope || "").toUpperCase() === "COMBINED_OVERALL");
  const ranks = c.map(r => Number(r.rank)).filter(Number.isFinite).sort((a,b)=>a-b);
  return { total_count:rows.length, combined_count:c.length, ranks_contiguous:ranks.length>0 && ranks.every((v,i)=>v===i+1), duplicate_rank_count:ranks.length-new Set(ranks).size, program_id_missing_count:c.filter(r=>!String(r.program_id||"").trim()).length, firm_id_missing_count:c.filter(r=>!String(r.firm_id||"").trim()).length };
}
function ageState(ts) { const t = Date.parse(String(ts || "")); if (!Number.isFinite(t)) return { state:"UNKNOWN", age_seconds:null }; const age=Math.max(0,Math.floor((Date.now()-t)/1000)); return { state:age*1000<=STALE_MS?"CURRENT":"STALE", age_seconds:age }; }
function countCheck(expected, actual) { return expected === null ? { expected:null, actual, match:false, reason:"READBACK_COUNT_MISSING" } : { expected, actual, match:expected===actual }; }

export async function OPTIONS() { return new Response(null, { status:204, headers:headers() }); }
export async function GET(request) {
  const checkedAt = new Date().toISOString();
  const url = new URL(request.url);
  const expectedBuild = String(url.searchParams.get("build") || "").trim() || null;
  const expectedDataVersion = String(url.searchParams.get("data") || "").trim() || null;
  try {
    const bridgeResult = await bridgeReadRanges();
    const r = bridgeResult.ranges;
    const traceV = r.trace, firmsV = r.firms, strictV = r.strict, sourcesV = r.sources, availV = r.availability;
    const eusV = r.eus, rankingsV = r.rankings, changesV = r.changes, s0V = r.s0, resetV = r.reset;

    const trace = parseTrace(traceV), strict = table(strictV), avail = table(availV), rankings = table(rankingsV), changes = table(changesV), s0 = table(s0V), reset = table(resetV);
    const readback = trace.find(isPropWebReadback) || null;
    const expected = readbackExpected(readback?.result || "");
    const liveCounts = { firms:oneColCount(firmsV), strict:strict.length, sources:oneColCount(sourcesV), availability:avail.length, eus:table(eusV).length, rankings:rankings.length };
    const checks = Object.fromEntries(Object.keys(liveCounts).map(k => [k, countCheck(expected[k], liveCounts[k])]));
    const countsMatch = Object.values(checks).every(x => x.match === true);
    const strictState = strictSummary(strict), rankState = rankingSummary(rankings);
    const s0Ready = s0.filter(r => String(r.s0_status||"").toUpperCase()==="PASS_FRESH_S0" && String(r.decision_state||"").toUpperCase()==="READY_TO_CONSIDER");
    const validFirmIds = new Set(firmsV.slice(1).map(r => String(r?.[0] || "").trim()).filter(Boolean));
    const orphan = changes.filter(r => !String(r.firm_id||"").trim() || (validFirmIds.size && !validFirmIds.has(String(r.firm_id||"").trim())) || !String(r.source_url||"").trim() || !String(r.verification_status||"").trim());
    const rbFresh = ageState(readback?.timestamp);
    const dataVersionMatch = expectedDataVersion ? expected.data_version === expectedDataVersion : true;
    const internalPass = Boolean(readback) && rbFresh.state === "CURRENT" && countsMatch && strictState.queue_count === strictState.bucket_sum && rankState.ranks_contiguous && rankState.duplicate_rank_count === 0 && rankState.firm_id_missing_count === 0 && rankState.program_id_missing_count === 0 && dataVersionMatch;
    const core = {
      schema_version:"AIO_PROP_CANONICAL_MANIFEST_v1",
      source_chain:["BASE_OFICIAL","APPS_SCRIPT_BRIDGE","ORCHESTRATOR","PAER_READ_ONLY_VIEW","DECISION_LAYER","PROP_WEB"],
      bridge:{ ...bridgeResult.bridge, mode:"GOOGLE_APPS_SCRIPT_BOUND_READ_ONLY_BRIDGE" },
      latest_trace_revision:trace[0] ? { event_id:trace[0].event_id, timestamp:trace[0].timestamp, routine_code:trace[0].routine_code } : null,
      material_propweb_readback:readback ? { event_id:readback.event_id, timestamp:readback.timestamp, run_id:readback.run_id, routine_code:readback.routine_code, expected, freshness:rbFresh } : null,
      live_counts:liveCounts, readback_count_checks:checks,
      paer:{ contract_revision:PAER_CONTRACT_REVISION, authority:"BASE_OFICIAL", mode:"READ_ONLY_VIEW" }, decision_layer:{ revision:DECISION_RUNTIME_REVISION },
      strict:strictState, ranking:rankState,
      availability:{ s0_hours:24, total_gate_rows:avail.length, ready_to_consider_count:s0Ready.length, rows:s0Ready.map(r=>({rank:r.rank,firm_id:r.firm_id,firm_name:r.firm_name,program_id:r.program_id,verified_at:r.verified_at,decision_state:r.decision_state})) },
      recent_material_changes:{ total_count:changes.length, blocked_orphan_count:orphan.length }, reset_watch:{ row_count:reset.filter(r=>String(r.firm_id||"").trim()).length, rows:reset.filter(r=>String(r.firm_id||"").trim()) },
      expected_prop_web:{ build_id:expectedBuild, data_version:expectedDataVersion, data_version_match:dataVersionMatch },
      guardrails:{ fail_closed:true, no_silent_rerank:true, availability_s0_not_weakened:true, orphan_actions_must_be_blocked_client_side:true, no_browser_side_sheets_access:true },
      domain_hashes:{ strict:digest(strict), availability:digest(avail), rankings:digest(rankings), recent_material_changes:digest(changes), s0:digest(s0) }
    };
    const manifestId = `AIOPROP-CM1-${digest(core).slice(0,16).toUpperCase()}`;
    return json({ ...core, manifest_id:manifestId, status:internalPass?"MANIFEST_READBACK_PASS":"MANIFEST_HOLD", checked_at:checkedAt, source:"GOOGLE_APPS_SCRIPT_SERVER_SIDE_BRIDGE" }, internalPass?200:409);
  } catch (error) {
    return json({ schema_version:"AIO_PROP_CANONICAL_MANIFEST_v1", status:"STATUS_UNAVAILABLE", reason:error?.code||"CANONICAL_MANIFEST_ERROR", checked_at:checkedAt, fail_closed:true }, 503);
  }
}
