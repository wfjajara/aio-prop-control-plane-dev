import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SHEET_ID = process.env.AIO_PROP_BASE_SHEET_ID || "1Ctfbr9Rk4apHUwcr7DdAUO4RCSCTLS-yZFZLUKsmVCU";
const TRACE_SHEET = process.env.AIO_PROP_TRACE_SHEET || "Execution_Trace_Log";
const STALE_MS = 24 * 60 * 60 * 1000;
const ROW_WINDOW = 320;

function headers() {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type"
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: headers() });
}

function normalizePrivateKey(value = "") {
  return value.replace(/\\n/g, "\n");
}

function base64url(value) {
  const b = Buffer.isBuffer(value) ? value : Buffer.from(value);
  return b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function getGoogleAccessToken() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY || "");
  if (!email || !privateKey) {
    const err = new Error("GOOGLE_CREDENTIALS_NOT_CONFIGURED");
    err.code = "GOOGLE_CREDENTIALS_NOT_CONFIGURED";
    throw err;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now - 30,
    exp: now + 3600
  }));
  const unsigned = `${header}.${claim}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), privateKey);
  const assertion = `${unsigned}.${base64url(signature)}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    }),
    cache: "no-store"
  });
  if (!tokenRes.ok) {
    const err = new Error(`GOOGLE_TOKEN_FAILED:${tokenRes.status}`);
    err.code = "GOOGLE_TOKEN_FAILED";
    throw err;
  }
  const token = await tokenRes.json();
  return token.access_token;
}

async function googleJson(url, token) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) {
    const err = new Error(`GOOGLE_SHEETS_FAILED:${res.status}`);
    err.code = res.status === 403 ? "BASE_ACCESS_DENIED" : "GOOGLE_SHEETS_FAILED";
    throw err;
  }
  return res.json();
}

function parseRows(values = []) {
  return values.map((r) => ({
    event_id: r[0] || "",
    timestamp: r[2] || "",
    event_code: r[7] || "",
    result: r[16] || "",
    status: r[17] || ""
  })).filter((r) => r.event_id && r.timestamp).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

function passReadback(row) {
  if (!row) return false;
  const code = String(row.event_code || "").toUpperCase();
  const status = String(row.status || "").toUpperCase();
  return code === "CANONICAL_PUBLISH_READBACK" && (status === "READBACK_PASS" || status === "PASS");
}

function derive(rows, buildId) {
  if (!rows.length) return { status: "STATUS_UNAVAILABLE", reason: "EMPTY_LIVE_RESULT", build_id: buildId };
  const base = rows[0];
  const latestReadback = rows.find(passReadback) || null;
  const localReadback = rows.find((r) => passReadback(r) && buildId && String(r.result || "").includes(buildId)) || null;

  if (!buildId) return { status: "STATUS_UNAVAILABLE", reason: "BUILD_ID_REQUIRED", base_revision: base, latest_readback: latestReadback };
  if (!localReadback) return { status: "UPDATE_PENDING", reason: "THIS_BUILD_NOT_READ_BACK", build_id: buildId, base_revision: base, latest_readback: latestReadback, build_readback: null };
  if (latestReadback && latestReadback.event_id !== localReadback.event_id) return { status: "UPDATE_PENDING", reason: "NEWER_CANONICAL_BUILD_EXISTS", build_id: buildId, base_revision: base, latest_readback: latestReadback, build_readback: localReadback };
  if (base.event_id !== localReadback.event_id) return { status: "UPDATE_PENDING", reason: "BASE_REVISION_AHEAD_OF_DATASET", build_id: buildId, base_revision: base, latest_readback: latestReadback, build_readback: localReadback };

  const readbackMs = Date.parse(localReadback.timestamp);
  if (!Number.isFinite(readbackMs)) return { status: "STATUS_UNAVAILABLE", reason: "INVALID_READBACK_TIMESTAMP", build_id: buildId, base_revision: base, latest_readback: latestReadback, build_readback: localReadback };
  const lagSeconds = Math.max(0, Math.floor((Date.now() - readbackMs) / 1000));
  if (Date.now() - readbackMs > STALE_MS) return { status: "STALE", reason: "READBACK_OLDER_THAN_24H", build_id: buildId, base_revision: base, latest_readback: latestReadback, build_readback: localReadback, last_sync_at: localReadback.timestamp, lag_seconds: lagSeconds };
  return { status: "SYNCED", reason: "BASE_DATASET_READBACK_MATCH", build_id: buildId, base_revision: base, latest_readback: latestReadback, build_readback: localReadback, last_sync_at: localReadback.timestamp, lag_seconds: lagSeconds };
}

async function readTraceRows(token) {
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(SHEET_ID)}?fields=sheets(properties(title,gridProperties(rowCount)))`;
  const meta = await googleJson(metaUrl, token);
  const sheet = (meta.sheets || []).find((s) => s?.properties?.title === TRACE_SHEET);
  if (!sheet) {
    const err = new Error("TRACE_SHEET_NOT_FOUND");
    err.code = "TRACE_SHEET_NOT_FOUND";
    throw err;
  }
  const rowCount = Number(sheet.properties?.gridProperties?.rowCount || 1);
  const startRow = Math.max(2, rowCount - ROW_WINDOW + 1);
  const range = `'${TRACE_SHEET.replace(/'/g, "''")}'!A${startRow}:R${rowCount}`;
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(SHEET_ID)}/values/${encodeURIComponent(range)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`;
  const payload = await googleJson(valuesUrl, token);
  return parseRows(payload.values || []);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: headers() });
}

export async function GET(request) {
  const checkedAt = new Date().toISOString();
  const url = new URL(request.url);
  const buildId = String(url.searchParams.get("build") || "").trim();
  try {
    const token = await getGoogleAccessToken();
    const rows = await readTraceRows(token);
    return json({ ...derive(rows, buildId), checked_at: checkedAt, source: "GOOGLE_SHEETS_SERVER_SIDE", source_sheet: TRACE_SHEET, fail_closed: true });
  } catch (error) {
    return json({ status: "STATUS_UNAVAILABLE", reason: error?.code || "SYNC_STATUS_ERROR", checked_at: checkedAt, build_id: buildId || null, source: "GOOGLE_SHEETS_SERVER_SIDE", fail_closed: true }, 503);
  }
}
