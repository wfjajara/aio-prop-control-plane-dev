import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API_VERSION = "v1";
const CONTRACT_VERSION = "DIS-19-v1";
const CONTRACT_FROZEN_AT = "2026-09-06";
const RUNTIME_SHEET_ID = process.env.AIO_DECISION_RUNTIME_SHEET_ID || "1kqJ5xEVijifOBsV1GL67TzFP6Vr3TyBW_DnS_gb_P64";
const BASE_SHEET_ID = process.env.AIO_PROP_BASE_SHEET_ID || "1Ctfbr9Rk4apHUwcr7DdAUO4RCSCTLS-yZFZLUKsmVCU";
const AUTH_BASE = process.env.AIO_AUTH_BASE || "https://ep-odd-queen-ac6cph0i.neonauth.sa-east-1.aws.neon.tech/aio_prop_auth_preview/auth";
const DATA_API = process.env.NEON_DATA_API_URL || "https://ep-odd-queen-ac6cph0i.apirest.sa-east-1.aws.neon.tech/aio_prop_control_dev/rest/v1";
const AVAILABILITY_S0_HOURS = 24;
const CACHE_TTL_MS = 15_000;

const CONTRACT = new Map([
  ["GET decision/readiness", { input: "firm_id|program_id", output: "state|reason_codes|freshness|gate_basis", hard_gates: "Availability; Strict; Current Evidence" }],
  ["GET rule-dna", { input: "firm_id|program_id", output: "dna_hash|normalized_rules|evidence_state", hard_gates: "Evidence provenance" }],
  ["POST compatibility", { input: "trader_profile|firm_id|program_id", output: "style_compatibility|restrictions|evidence", hard_gates: "No inference from absence" }],
  ["POST scenario", { input: "trader_profile|preferences", output: "candidate_results|conflicts|readiness", hard_gates: "Decision Readiness hard gate for recommendation" }],
  ["POST portfolio", { input: "selected_firm_ids", output: "diversification_dimensions|readiness_mix|warnings", hard_gates: "No risk-reduction guarantee" }],
  ["GET explain-ranking", { input: "firm_id|ranking_id", output: "rank|RRBE|EUS|availability|strict|explanation", hard_gates: "No silent reranking" }],
  ["GET changes", { input: "firm_id|since", output: "material_changes|decision_effect", hard_gates: "Traceable change evidence" }],
  ["POST passport", { input: "firm_id|profile", output: "timestamped_decision_snapshot", hard_gates: "All decision gates preserved" }],
  ["GET digital-twin", { input: "firm_id", output: "identity|programs|rules|sources|readiness|version", hard_gates: "Unknown explicit" }],
  ["GET unknowns", { input: "firm_id", output: "critical_unknowns|next_verification", hard_gates: "Unknown != negative" }],
  ["GET research-queue", { input: "scope", output: "ordered_existing_eligible_work|lane|trigger", hard_gates: "Stop rules; saturation; executability" }]
]);

const VERSION_POLICY = Object.freeze({
  policy_id: "DIS19-VERSION-POLICY-v1",
  public_path_major: "/v1",
  additive_backward_compatible_fields: "ALLOWED",
  breaking_contract_change: "REQUIRES_NEW_MAJOR_PATH",
  frozen_contract_date: CONTRACT_FROZEN_AT,
  no_silent_contract_rewrite: true
});

const globalState = globalThis;
if (!globalState.__aioDis19TableCache) globalState.__aioDis19TableCache = new Map();
if (!globalState.__aioDis19RateBuckets) globalState.__aioDis19RateBuckets = new Map();
const tableCache = globalState.__aioDis19TableCache;
const rateBuckets = globalState.__aioDis19RateBuckets;

let googleTokenCache = { token: null, expiresAt: 0 };

function headers(extra = {}) {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "x-aio-api-version": API_VERSION,
    "x-aio-contract-version": CONTRACT_VERSION,
    "x-aio-version-policy": VERSION_POLICY.policy_id,
    "x-robots-tag": "noindex",
    ...extra
  };
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), { status, headers: headers(extraHeaders) });
}

function fail(status, code, extra = {}) {
  return json({ status: code, fail_closed: true, api_version: API_VERSION, contract_version: CONTRACT_VERSION, ...extra }, status);
}

function normalizePrivateKey(value = "") {
  return value.replace(/\\n/g, "\n");
}

function base64url(value) {
  const b = Buffer.isBuffer(value) ? value : Buffer.from(value);
  return b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeJwt(token) {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(Buffer.from(p, "base64").toString("utf8"));
  } catch {
    return {};
  }
}

async function googleAccessToken() {
  if (googleTokenCache.token && googleTokenCache.expiresAt > Date.now() + 60_000) return googleTokenCache.token;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY || "");
  if (!email || !privateKey) {
    const e = new Error("GOOGLE_CREDENTIALS_NOT_CONFIGURED");
    e.code = "GOOGLE_CREDENTIALS_NOT_CONFIGURED";
    throw e;
  }
  const now = Math.floor(Date.now() / 1000);
  const h = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const c = base64url(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now - 30,
    exp: now + 3600
  }));
  const unsigned = `${h}.${c}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), privateKey);
  const assertion = `${unsigned}.${base64url(signature)}`;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth2:grant-type:jwt-bearer", assertion }),
    cache: "no-store"
  });
  if (!r.ok) {
    const e = new Error(`GOOGLE_TOKEN_FAILED:${r.status}`);
    e.code = "GOOGLE_TOKEN_FAILED";
    throw e;
  }
  const data = await r.json();
  googleTokenCache = { token: data.access_token, expiresAt: Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000 };
  return data.access_token;
}

async function googleValues(spreadsheetId, tab, endColumn = "AZ") {
  const cacheKey = `${spreadsheetId}|${tab}|${endColumn}`;
  const cached = tableCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.values;
  const token = await googleAccessToken();
  const range = `'${String(tab).replace(/'/g, "''")}'!A:${endColumn}`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`;
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!r.ok) {
    const e = new Error(`GOOGLE_SHEETS_FAILED:${r.status}:${tab}`);
    e.code = r.status === 403 ? "SHEET_ACCESS_DENIED" : "GOOGLE_SHEETS_FAILED";
    throw e;
  }
  const payload = await r.json();
  const values = payload.values || [];
  tableCache.set(cacheKey, { values, expiresAt: Date.now() + CACHE_TTL_MS });
  return values;
}

async function readTable(spreadsheetId, tab, headerKey, endColumn = "AZ") {
  const values = await googleValues(spreadsheetId, tab, endColumn);
  const headerIndex = values.findIndex((r) => Array.isArray(r) && r.map(String).includes(headerKey));
  if (headerIndex < 0) throw Object.assign(new Error(`HEADER_NOT_FOUND:${tab}:${headerKey}`), { code: "SOURCE_SCHEMA_DRIFT" });
  const header = values[headerIndex].map((v) => String(v || "").trim());
  return values.slice(headerIndex + 1)
    .filter((r) => Array.isArray(r) && r.some((v) => String(v || "").trim() !== ""))
    .map((r) => Object.fromEntries(header.map((key, i) => [key, r[i] ?? ""])));
}

function bearer(request) {
  const v = request.headers.get("authorization") || "";
  const m = v.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

async function sessionToken(request) {
  const cookie = request.headers.get("cookie") || "";
  if (!cookie) return null;
  try {
    const r = await fetch(`${AUTH_BASE}/get-session`, {
      headers: { cookie, accept: "application/json", "user-agent": request.headers.get("user-agent") || "aio-dis19" },
      cache: "no-store"
    });
    if (!r.ok) return null;
    return r.headers.get("set-auth-jwt") || null;
  } catch {
    return null;
  }
}

async function dataRpc(token, name, body = {}) {
  const r = await fetch(`${DATA_API}/rpc/${encodeURIComponent(name)}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "content-type": "application/json",
      "accept-profile": "api_a2",
      "content-profile": "api_a2",
      prefer: "return=representation"
    },
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: r.ok, status: r.status, data, text };
}

async function authenticate(request) {
  const token = bearer(request) || await sessionToken(request);
  if (!token) return { ok: false, response: fail(401, "AUTH_REQUIRED") };
  const claims = decodeJwt(token);
  const ctx = await dataRpc(token, "session_context", {});
  if ([401, 403].includes(ctx.status) && !ctx.ok) {
    return { ok: false, response: fail(401, "AUTH_INVALID_OR_EXPIRED") };
  }
  if (!ctx.ok && ctx.status >= 500) {
    return { ok: false, response: fail(503, "AUTH_CONTEXT_UNAVAILABLE") };
  }
  const memberships = Array.isArray(ctx.data) ? ctx.data : [];
  return { ok: true, token, subject: claims.sub || null, memberships };
}

function ratePolicy() {
  const maxRequests = Number(process.env.AIO_DECISION_API_RATE_LIMIT_MAX || 0);
  const windowMs = Number(process.env.AIO_DECISION_API_RATE_LIMIT_WINDOW_MS || 0);
  const configured = Number.isInteger(maxRequests) && maxRequests > 0 && Number.isInteger(windowMs) && windowMs > 0;
  return configured
    ? { state: "CONFIGURED_APPROVED_EXTERNALLY", bounded: true, max_requests: maxRequests, window_ms: windowMs }
    : { state: "APPROVED_NUMERIC_THRESHOLD_NOT_CONFIGURED", bounded: false, max_requests: null, window_ms: null };
}

function enforceRateLimit(identity, routeKey) {
  const policy = ratePolicy();
  if (!policy.bounded) return { ok: true, policy, remaining: null, resetAt: null };
  const now = Date.now();
  const key = `${identity || "unknown"}|${routeKey}`;
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) bucket = { count: 0, resetAt: now + policy.window_ms };
  bucket.count += 1;
  rateBuckets.set(key, bucket);
  const remaining = Math.max(0, policy.max_requests - bucket.count);
  if (bucket.count > policy.max_requests) return { ok: false, policy, remaining: 0, resetAt: bucket.resetAt };
  return { ok: true, policy, remaining, resetAt: bucket.resetAt };
}

function parseNumber(value) {
  const s = String(value ?? "").trim();
  if (!s) return null;
  const normalized = s.includes(",") && !s.includes(".") ? s.replace(",", ".") : s.replace(/,/g, "");
  const n = Number(normalized.replace(/[^\d.+-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function isoDateMs(value) {
  if (!value) return NaN;
  const s = String(value).trim();
  const direct = Date.parse(s);
  if (Number.isFinite(direct)) return direct;
  const numeric = parseNumber(s);
  if (Number.isFinite(numeric) && numeric > 20_000 && numeric < 100_000) {
    return Date.UTC(1899, 11, 30) + numeric * 86400_000;
  }
  return NaN;
}

function hashJson(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function queryValue(url, key) {
  return new URL(url).searchParams.get(key);
}

async function bodyJson(request) {
  try { return await request.json(); } catch { return {}; }
}

function contractMeta(routeKey) {
  const contract = CONTRACT.get(routeKey);
  return { api_version: API_VERSION, contract_version: CONTRACT_VERSION, contract_frozen_at: CONTRACT_FROZEN_AT, version_policy: VERSION_POLICY, frozen_contract: contract };
}

async function sourceTablesForReadiness() {
  const [strict, availability] = await Promise.all([
    readTable(BASE_SHEET_ID, "Strict_Resolution_Queue", "firm_id", "AD"),
    readTable(BASE_SHEET_ID, "Availability_Gate", "program_id", "P")
  ]);
  return { strict, availability };
}

function chooseAvailability(rows, firmName, programId) {
  const matches = rows.filter((r) => {
    if (programId) return String(r.program_id) === String(programId);
    return String(r.firm_name || "").toLowerCase() === String(firmName || "").toLowerCase();
  });
  return matches.sort((a, b) => (isoDateMs(b.verified_at || b.snapshot_date) || 0) - (isoDateMs(a.verified_at || a.snapshot_date) || 0))[0] || null;
}

function readinessFromRows(firmId, programId, firmName, strictRows, availabilityRows) {
  const strict = strictRows.find((r) => String(r.firm_id) === String(firmId)) || null;
  const availability = chooseAvailability(availabilityRows, firmName, programId);
  const reasons = [];
  const now = Date.now();
  const verifiedMs = availability ? isoDateMs(availability.verified_at || availability.snapshot_date) : NaN;
  const ageHours = Number.isFinite(verifiedMs) ? Math.max(0, (now - verifiedMs) / 3600_000) : null;
  const availabilityState = String(availability?.availability_state || "UNKNOWN").toUpperCase();
  const purchaseGate = String(availability?.new_purchase_gate || "").toUpperCase();
  const confirmedUnavailable = /UNAVAILABLE|CLOSED|DISABLED/.test(availabilityState) || purchaseGate === "FAIL";
  const currentAvailability = !!availability && Number.isFinite(ageHours) && ageHours <= AVAILABILITY_S0_HOURS && purchaseGate === "PASS" && /AVAILABLE/.test(availabilityState);

  let state;
  if (confirmedUnavailable && Number.isFinite(ageHours) && ageHours <= AVAILABILITY_S0_HOURS) {
    state = "UNAVAILABLE";
    reasons.push("PROGRAM_CLOSED_OR_NEW_PURCHASE_DISABLED");
  } else if (!availability) {
    state = "INSUFFICIENT_EVIDENCE";
    reasons.push("AVAILABILITY_UNKNOWN");
  } else if (!Number.isFinite(ageHours) || ageHours > AVAILABILITY_S0_HOURS) {
    state = "INSUFFICIENT_EVIDENCE";
    reasons.push("AVAILABILITY_S0_EXPIRED");
  } else if (!currentAvailability) {
    state = "INSUFFICIENT_EVIDENCE";
    reasons.push("AVAILABILITY_UNKNOWN");
  } else if (!strict) {
    state = "INSUFFICIENT_EVIDENCE";
    reasons.push("STRICT_STATE_MISSING");
  } else {
    const critical = [
      "jurisdiction_gate", "legal_identity_gate", "primary_authority_gate", "operation_model_gate",
      "terms_rules_gate", "entity_graph_gate", "material_contradiction_gate", "current_evidence_gate"
    ];
    const failures = critical.filter((k) => String(strict[k] || "").toUpperCase() !== "PASS");
    const distance = parseNumber(strict.distance_to_strict);
    if (failures.length || distance !== 0) {
      state = "NOT_READY";
      reasons.push("STRICT_CRITICAL_GATE_OPEN", ...failures.map((x) => `${x.toUpperCase()}_${String(strict[x] || "UNKNOWN").toUpperCase()}`));
    } else {
      state = "READY_TO_CONSIDER";
      reasons.push("NONE_CRITICAL");
    }
  }

  return {
    state,
    reason_codes: [...new Set(reasons)],
    freshness: {
      availability_s0_hours: AVAILABILITY_S0_HOURS,
      verified_at: availability?.verified_at || availability?.snapshot_date || null,
      age_hours: ageHours == null ? null : Number(ageHours.toFixed(3)),
      current: currentAvailability,
      evidence_state: availability?.evidence_state || null
    },
    gate_basis: {
      availability: availability ? {
        program_id: availability.program_id || null,
        state: availability.availability_state || null,
        new_purchase_gate: availability.new_purchase_gate || null,
        recommendation_status: availability.recommendation_status || null,
        blocker: availability.blocker || null
      } : null,
      strict: strict ? {
        distance_to_strict: parseNumber(strict.distance_to_strict),
        primary_blocker: strict.primary_blocker || null,
        status: strict.status || null,
        jurisdiction_gate: strict.jurisdiction_gate || null,
        legal_identity_gate: strict.legal_identity_gate || null,
        primary_authority_gate: strict.primary_authority_gate || null,
        operation_model_gate: strict.operation_model_gate || null,
        terms_rules_gate: strict.terms_rules_gate || null,
        entity_graph_gate: strict.entity_graph_gate || null,
        material_contradiction_gate: strict.material_contradiction_gate || null,
        current_evidence_gate: strict.current_evidence_gate || null
      } : null
    },
    provenance: {
      sources: [
        { workbook: "AIO Prop Intelligence — Base Oficial do Protótipo v1", sheet: "Strict_Resolution_Queue", firm_id: firmId },
        { workbook: "AIO Prop Intelligence — Base Oficial do Protótipo v1", sheet: "Availability_Gate", program_id: availability?.program_id || programId || null, source_url: availability?.source_url || null }
      ]
    }
  };
}

async function decisionReadiness(firmId, programId) {
  const twins = await readTable(RUNTIME_SHEET_ID, "Digital Twin", "firm_id", "Q");
  const twin = twins.find((r) => String(r.firm_id) === String(firmId));
  if (!twin) return null;
  const { strict, availability } = await sourceTablesForReadiness();
  return { firm: twin, readiness: readinessFromRows(firmId, programId, twin.firm_name, strict, availability) };
}

async function handleReadiness(request) {
  const firmId = queryValue(request.url, "firm_id");
  const programId = queryValue(request.url, "program_id");
  if (!firmId) return fail(400, "FIRM_ID_REQUIRED", contractMeta("GET decision/readiness"));
  const result = await decisionReadiness(firmId, programId);
  if (!result) return fail(404, "FIRM_NOT_FOUND", { firm_id: firmId, ...contractMeta("GET decision/readiness") });
  return json({ firm_id: firmId, firm_name: result.firm.firm_name, program_id: programId || null, ...result.readiness, ...contractMeta("GET decision/readiness") });
}

async function handleRuleDna(request) {
  const firmId = queryValue(request.url, "firm_id");
  const programId = queryValue(request.url, "program_id");
  if (!firmId || !programId) return fail(400, "FIRM_AND_PROGRAM_REQUIRED", contractMeta("GET rule-dna"));
  const rows = await readTable(RUNTIME_SHEET_ID, "Rule DNA", "dna_id", "Q");
  const row = rows.find((r) => String(r.firm_id) === String(firmId) && String(r.program_id) === String(programId));
  if (!row) return fail(404, "RULE_DNA_NOT_FOUND", { firm_id: firmId, program_id: programId, ...contractMeta("GET rule-dna") });
  const normalizedRules = {
    profit_target: row.profit_target || "UNKNOWN",
    daily_loss: row.daily_loss || "UNKNOWN",
    max_loss: row.max_loss || "UNKNOWN",
    drawdown_method: row.drawdown_method || "UNKNOWN",
    consistency: row.consistency || "UNKNOWN",
    min_trading_days: row.min_trading_days || "UNKNOWN",
    news_rule: row.news_rule || "UNKNOWN",
    weekend_rule: row.weekend_rule || "UNKNOWN",
    automation_rule: row.automation_rule || "UNKNOWN"
  };
  const dnaHash = hashJson({ firm_id: firmId, program_id: programId, normalized_rules: normalizedRules });
  const total = parseNumber(row.rule_count) || 0;
  const verified = parseNumber(row.verified_current_count) || 0;
  const authority = parseNumber(row.authority_a_count) || 0;
  const evidenceState = total > 0 && verified === total && authority > 0 ? "VERIFIED_CURRENT" : total > 0 ? "PARTIAL_OR_NOT_CURRENT" : "UNKNOWN";
  return json({
    firm_id: firmId,
    firm_name: row.firm_name || null,
    program_id: programId,
    program_name: row.program_name || null,
    dna_hash: dnaHash,
    normalized_rules: normalizedRules,
    evidence_state: evidenceState,
    provenance: {
      dna_id: row.dna_id,
      rule_count: total,
      authority_a_count: authority,
      verified_current_count: verified,
      workbook: "AIO Decision Intelligence — Runtime v1",
      sheet: "Rule DNA"
    },
    ...contractMeta("GET rule-dna")
  });
}

async function handleCompatibility(request, body) {
  const firmId = body.firm_id;
  const programId = body.program_id || null;
  const traderProfile = body.trader_profile || {};
  if (!firmId) return fail(400, "FIRM_ID_REQUIRED", contractMeta("POST compatibility"));
  const rows = await readTable(RUNTIME_SHEET_ID, "Rule Compatibility", "firm_id", "Q");
  const row = rows.find((r) => String(r.firm_id) === String(firmId));
  if (!row) return fail(404, "COMPATIBILITY_NOT_FOUND", { firm_id: firmId, ...contractMeta("POST compatibility") });
  const keys = ["scalping", "intraday", "swing", "news", "overnight", "weekend", "automated"];
  const map = Object.fromEntries(keys.map((k) => [k, row[k] || "NOT_VERIFIED"]));
  const requested = String(traderProfile.strategy || "").toLowerCase();
  const selectedState = keys.includes(requested) ? map[requested] : null;
  const restrictions = keys.filter((k) => !["FAVORABLE", "NOT_VERIFIED"].includes(String(map[k]).toUpperCase())).map((k) => ({ strategy: k, state: map[k] }));
  return json({
    firm_id: firmId,
    firm_name: row.firm_name || null,
    program_id: programId,
    style_compatibility: requested && keys.includes(requested) ? { strategy: requested, state: selectedState } : map,
    restrictions,
    evidence: {
      compiler_state: row.compiler_state || "INSUFFICIENT_RULE_EVIDENCE",
      evidence_rule_count: parseNumber(row.evidence_rule_count) || 0,
      note: row.notes || "Explicit rules only; absence is NOT_VERIFIED.",
      no_inference_from_absence: true,
      provenance: { workbook: "AIO Decision Intelligence — Runtime v1", sheet: "Rule Compatibility" }
    },
    ...contractMeta("POST compatibility")
  });
}

async function scenarioCandidates(traderProfile = {}, preferences = {}) {
  const [rankings, twins, compatibility, strictRows, availabilityRows] = await Promise.all([
    readTable(BASE_SHEET_ID, "Materialized_Rankings", "ranking_id", "X"),
    readTable(RUNTIME_SHEET_ID, "Digital Twin", "twin_id", "Q"),
    readTable(RUNTIME_SHEET_ID, "Rule Compatibility", "firm_id", "Q"),
    readTable(BASE_SHEET_ID, "Strict_Resolution_Queue", "strict_queue_id", "AD"),
    readTable(BASE_SHEET_ID, "Availability_Gate", "program_id", "P")
  ]);
  const market = String(traderProfile.market || preferences.market || "ALL").toUpperCase();
  const strategy = String(traderProfile.strategy || preferences.strategy || "").toLowerCase();
  const readinessPolicy = String(preferences.readiness_policy || traderProfile.readiness_policy || "STRICT").toUpperCase();
  const baseline = rankings.filter((r) => String(r.scope) === "COMBINED_OVERALL").sort((a, b) => (parseNumber(a.rank) || 9999) - (parseNumber(b.rank) || 9999));
  const selected = baseline.filter((r) => market === "ALL" || String(r.profile_bucket || "").toUpperCase() === market).slice(0, 25);
  const conflicts = [];
  const candidateResults = selected.map((r) => {
    const twin = twins.find((t) => String(t.firm_id) === String(r.firm_id));
    const readiness = readinessFromRows(r.firm_id, r.program_id, r.firm_name, strictRows, availabilityRows);
    const comp = compatibility.find((c) => String(c.firm_id) === String(r.firm_id));
    const compatibilityState = strategy && comp ? (comp[strategy] || "NOT_VERIFIED") : null;
    const recommendationEligible = readiness.state === "READY_TO_CONSIDER" ||
      (readinessPolicy === "CONSIDER_WITH_CAUTION" && readiness.state === "CONSIDER_WITH_CAUTION");
    if (!recommendationEligible) conflicts.push({ firm_id: r.firm_id, program_id: r.program_id, type: "DECISION_READINESS_BLOCK", state: readiness.state, reason_codes: readiness.reason_codes });
    return {
      baseline_rank: parseNumber(r.rank),
      ranking_id: r.ranking_id,
      firm_id: r.firm_id,
      firm_name: r.firm_name,
      program_id: r.program_id,
      program_name: r.program_name,
      profile_bucket: r.profile_bucket,
      combined_score: parseNumber(r.combined_score),
      rrbe_score: parseNumber(r.rrbe_score),
      eus_score: parseNumber(r.eus_score),
      compatibility: compatibilityState ? { strategy, state: compatibilityState } : null,
      readiness: readiness.state,
      readiness_reason_codes: readiness.reason_codes,
      recommendation_eligible: recommendationEligible,
      identity_context: twin ? { jurisdiction: twin.jurisdiction || "UNKNOWN", legal_entity: twin.legal_entity || "UNKNOWN" } : null,
      provenance: { ranking_source_url: r.source_url || null, ranking_snapshot_at: r.snapshot_at || null }
    };
  });
  return {
    candidate_results: candidateResults,
    conflicts,
    readiness: {
      policy: readinessPolicy,
      hard_gate_preserved: true,
      baseline_rank_order_preserved: true,
      priority_requested: preferences.priority || traderProfile.priority || "BALANCED",
      no_silent_reranking: true
    }
  };
}

async function handleScenario(request, body) {
  const traderProfile = body.trader_profile || {};
  const preferences = body.preferences || {};
  const result = await scenarioCandidates(traderProfile, preferences);
  return json({ ...result, ...contractMeta("POST scenario") });
}

async function handlePortfolio(request, body) {
  const selected = Array.isArray(body.selected_firm_ids) ? [...new Set(body.selected_firm_ids.map(String))] : [];
  if (selected.length < 2 || selected.length > 5) return fail(400, "SELECTION_SIZE_MUST_BE_2_TO_5", contractMeta("POST portfolio"));
  const [twins, rankings, strictRows, availabilityRows] = await Promise.all([
    readTable(RUNTIME_SHEET_ID, "Digital Twin", "twin_id", "Q"),
    readTable(BASE_SHEET_ID, "Materialized_Rankings", "ranking_id", "X"),
    readTable(BASE_SHEET_ID, "Strict_Resolution_Queue", "strict_queue_id", "AD"),
    readTable(BASE_SHEET_ID, "Availability_Gate", "program_id", "P")
  ]);
  const members = selected.map((firmId) => {
    const twin = twins.find((t) => String(t.firm_id) === firmId) || null;
    const ranking = rankings.filter((r) => String(r.firm_id) === firmId).sort((a, b) => (parseNumber(a.rank) || 9999) - (parseNumber(b.rank) || 9999))[0] || null;
    const readiness = readinessFromRows(firmId, ranking?.program_id || null, twin?.firm_name || ranking?.firm_name || "", strictRows, availabilityRows);
    return {
      firm_id: firmId,
      firm_name: twin?.firm_name || ranking?.firm_name || null,
      program_id: ranking?.program_id || null,
      jurisdiction: twin?.jurisdiction || "UNKNOWN",
      legal_entity: twin?.legal_entity || "UNKNOWN",
      market: twin?.market || ranking?.profile_bucket || "UNKNOWN",
      platform: ranking?.platform_summary || "UNKNOWN",
      readiness: readiness.state,
      readiness_reason_codes: readiness.reason_codes
    };
  });
  const distinct = (key) => [...new Set(members.map((m) => m[key]).filter((v) => v && v !== "UNKNOWN"))];
  const readinessMix = members.reduce((acc, m) => ((acc[m.readiness] = (acc[m.readiness] || 0) + 1), acc), {});
  const blocked = members.filter((m) => m.readiness !== "READY_TO_CONSIDER");
  return json({
    members,
    diversification_dimensions: {
      jurisdiction: { distinct_count: distinct("jurisdiction").length, values: distinct("jurisdiction") },
      legal_entity: { distinct_count: distinct("legal_entity").length, values: distinct("legal_entity") },
      platform: { distinct_count: distinct("platform").length, values: distinct("platform") },
      market: { distinct_count: distinct("market").length, values: distinct("market") }
    },
    readiness_mix: readinessMix,
    warnings: [
      "DESCRIPTIVE_DIVERSIFICATION_ONLY_NO_RISK_REDUCTION_GUARANTEE",
      ...(blocked.length ? ["PORTFOLIO_CONTAINS_NOT_READY_MEMBERS"] : [])
    ],
    winner_rule: "NO_SINGLE_WINNER_IF_ANY_NOT_READY",
    no_risk_reduction_guarantee: true,
    ...contractMeta("POST portfolio")
  });
}

async function handleExplainRanking(request) {
  const firmId = queryValue(request.url, "firm_id");
  const rankingId = queryValue(request.url, "ranking_id");
  if (!firmId) return fail(400, "FIRM_ID_REQUIRED", contractMeta("GET explain-ranking"));
  const [rankings, strictRows, availabilityRows] = await Promise.all([
    readTable(BASE_SHEET_ID, "Materialized_Rankings", "ranking_id", "X"),
    readTable(BASE_SHEET_ID, "Strict_Resolution_Queue", "strict_queue_id", "AD"),
    readTable(BASE_SHEET_ID, "Availability_Gate", "program_id", "P")
  ]);
  let candidates = rankings.filter((r) => String(r.firm_id) === String(firmId));
  if (rankingId) candidates = candidates.filter((r) => String(r.ranking_id) === String(rankingId));
  const row = candidates.sort((a, b) => (parseNumber(a.rank) || 9999) - (parseNumber(b.rank) || 9999))[0];
  if (!row) return fail(404, "RANKING_NOT_FOUND", { firm_id: firmId, ranking_id: rankingId || null, ...contractMeta("GET explain-ranking") });
  const readiness = readinessFromRows(row.firm_id, row.program_id, row.firm_name, strictRows, availabilityRows);
  return json({
    firm_id: row.firm_id,
    firm_name: row.firm_name,
    program_id: row.program_id,
    program_name: row.program_name,
    ranking_id: row.ranking_id,
    rank: parseNumber(row.rank),
    RRBE: parseNumber(row.rrbe_score),
    EUS: parseNumber(row.eus_score),
    combined_score: parseNumber(row.combined_score),
    availability: readiness.gate_basis.availability,
    strict: readiness.gate_basis.strict,
    decision_readiness: readiness.state,
    explanation: {
      text: `Baseline rank ${row.rank} is read directly from the canonical Materialized_Rankings snapshot. Decision Readiness is evaluated independently and cannot silently reorder or promote a blocked candidate.`,
      baseline_rank_preserved: true,
      no_silent_reranking: true,
      query_ready_state: row.query_ready_state || null,
      notes: row.notes || null
    },
    provenance: { source_url: row.source_url || null, snapshot_at: row.snapshot_at || null, workbook: "AIO Prop Intelligence — Base Oficial do Protótipo v1", sheet: "Materialized_Rankings" },
    ...contractMeta("GET explain-ranking")
  });
}

async function handleChanges(request) {
  const firmId = queryValue(request.url, "firm_id");
  const since = queryValue(request.url, "since");
  if (!firmId) return fail(400, "FIRM_ID_REQUIRED", contractMeta("GET changes"));
  const rows = await readTable(BASE_SHEET_ID, "Recent_Material_Changes", "change_rank", "P");
  const sinceMs = since ? isoDateMs(since) : NaN;
  const changes = rows.filter((r) => String(r.firm_id) === String(firmId))
    .filter((r) => !Number.isFinite(sinceMs) || (isoDateMs(r.event_date) || 0) >= sinceMs)
    .map((r) => ({
      event_date: r.event_date || null,
      change_domain: r.change_domain || null,
      previous_state: r.previous_state || null,
      current_state: r.current_state || null,
      materiality: r.materiality || null,
      verification_status: r.verification_status || null,
      decision_effect: r.decision_effect || null,
      source_url: r.source_url || null,
      evidence_confidence_0_100: parseNumber(r.evidence_confidence_0_100),
      notes: r.notes || null
    }));
  return json({
    firm_id: firmId,
    since: since || null,
    material_changes: changes,
    decision_effect: changes.map((c) => c.decision_effect).filter(Boolean),
    provenance: { workbook: "AIO Prop Intelligence — Base Oficial do Protótipo v1", sheet: "Recent_Material_Changes", traceable_only: true },
    ...contractMeta("GET changes")
  });
}

async function handlePassport(auth, body) {
  const firmId = body.firm_id;
  const profile = body.profile || {};
  const programId = profile.program_id || body.program_id || null;
  if (!firmId) return fail(400, "FIRM_ID_REQUIRED", contractMeta("POST passport"));
  if (!auth.memberships.length) return fail(403, "TENANT_MEMBERSHIP_REQUIRED", contractMeta("POST passport"));
  const tenantIds = [...new Set(auth.memberships.map((m) => String(m.tenant_id || "")).filter(Boolean))];
  if (tenantIds.length !== 1) return fail(409, "TENANT_CONTEXT_AMBIGUOUS", { membership_count: tenantIds.length, ...contractMeta("POST passport") });
  const current = await decisionReadiness(firmId, programId);
  if (!current) return fail(404, "FIRM_NOT_FOUND", { firm_id: firmId, ...contractMeta("POST passport") });
  const snapshot = {
    captured_at: new Date().toISOString(),
    firm_id: firmId,
    firm_name: current.firm.firm_name,
    program_id: programId,
    profile,
    decision_readiness: current.readiness,
    api_contract: contractMeta("POST passport")
  };
  const sha = hashJson(snapshot);
  const rpc = await dataRpc(auth.token, "passport_append", {
    p_tenant_id: tenantIds[0],
    p_firm_id: firmId,
    p_program_id: programId,
    p_decision_state: current.readiness.state,
    p_payload: snapshot,
    p_snapshot_version: CONTRACT_VERSION,
    p_content_sha256: sha
  });
  if (!rpc.ok) return fail(rpc.status >= 400 && rpc.status < 600 ? rpc.status : 502, "PASSPORT_APPEND_FAILED", { upstream_status: rpc.status, ...contractMeta("POST passport") });
  return json({
    timestamped_decision_snapshot: snapshot,
    sha256: sha,
    persistence: "REMOTE_APPEND_ONLY",
    tenant_id: tenantIds[0],
    subject_id: auth.subject,
    readback: rpc.data,
    ...contractMeta("POST passport")
  }, 201);
}

async function handleDigitalTwin(request) {
  const firmId = queryValue(request.url, "firm_id");
  if (!firmId) return fail(400, "FIRM_ID_REQUIRED", contractMeta("GET digital-twin"));
  const [twins, dna, strictRows] = await Promise.all([
    readTable(RUNTIME_SHEET_ID, "Digital Twin", "twin_id", "Q"),
    readTable(RUNTIME_SHEET_ID, "Rule DNA", "dna_id", "Q"),
    readTable(BASE_SHEET_ID, "Strict_Resolution_Queue", "strict_queue_id", "AD")
  ]);
  const twin = twins.find((r) => String(r.firm_id) === String(firmId));
  if (!twin) return fail(404, "FIRM_NOT_FOUND", { firm_id: firmId, ...contractMeta("GET digital-twin") });
  const programs = dna.filter((r) => String(r.firm_id) === String(firmId)).map((r) => ({
    program_id: r.program_id, program_name: r.program_name, rule_count: parseNumber(r.rule_count), verified_current_count: parseNumber(r.verified_current_count)
  }));
  const strict = strictRows.find((r) => String(r.firm_id) === String(firmId)) || null;
  return json({
    firm_id: firmId,
    identity: {
      legal_entity: twin.legal_entity || "UNKNOWN",
      jurisdiction: twin.jurisdiction || "UNKNOWN",
      registration_id: twin.registration_id || "UNKNOWN",
      market: twin.market || "UNKNOWN"
    },
    programs,
    rules: { rule_count: parseNumber(twin.rule_count) || 0 },
    sources: { source_count: parseNumber(twin.source_count) || 0, authority_a_sources: parseNumber(twin.authority_a_sources) || 0, latest_source_at: twin.latest_source_at || null },
    readiness: {
      strict_distance: strict ? parseNumber(strict.distance_to_strict) : parseNumber(twin.strict_distance),
      strict_blocker: strict?.primary_blocker || twin.strict_blocker || "UNKNOWN",
      availability_state: twin.availability_state || "UNKNOWN",
      decision_readiness_snapshot: twin.decision_readiness || "UNKNOWN",
      readiness_reason_snapshot: twin.readiness_reason || "UNKNOWN"
    },
    version: { twin_id: twin.twin_id, contract_version: CONTRACT_VERSION, unknown_explicit: true },
    provenance: { workbook: "AIO Decision Intelligence — Runtime v1", sheet: "Digital Twin" },
    ...contractMeta("GET digital-twin")
  });
}

async function handleUnknowns(request) {
  const firmId = queryValue(request.url, "firm_id");
  if (!firmId) return fail(400, "FIRM_ID_REQUIRED", contractMeta("GET unknowns"));
  const [risks, queue, strictRows] = await Promise.all([
    readTable(RUNTIME_SHEET_ID, "Risk & Unknowns", "firm_id", "Q"),
    readTable(RUNTIME_SHEET_ID, "Research Autopilot", "queue_rank", "Q"),
    readTable(BASE_SHEET_ID, "Strict_Resolution_Queue", "strict_queue_id", "AD")
  ]);
  const risk = risks.find((r) => String(r.firm_id) === String(firmId));
  if (!risk) return fail(404, "UNKNOWN_REGISTER_NOT_FOUND", { firm_id: firmId, ...contractMeta("GET unknowns") });
  const mission = queue.find((r) => String(r.firm_id) === String(firmId));
  const strict = strictRows.find((r) => String(r.firm_id) === String(firmId));
  const unknowns = String(risk.critical_unknowns || "").split("|").map((x) => x.trim()).filter(Boolean);
  return json({
    firm_id: firmId,
    firm_name: risk.firm_name || null,
    critical_unknowns: unknowns,
    critical_unknown_count: parseNumber(risk.critical_unknown_count) || unknowns.length,
    next_verification: mission?.next_action || strict?.next_action || null,
    route: mission?.recommended_lane || strict?.primary_authority_route || null,
    trigger: mission?.reopen_trigger || null,
    epistemic_rule: "UNKNOWN_IS_NOT_NEGATIVE",
    unknown_is_negative: false,
    provenance: { workbook: "AIO Decision Intelligence — Runtime v1", sheets: ["Risk & Unknowns", "Research Autopilot"], base_sheet: "Strict_Resolution_Queue" },
    ...contractMeta("GET unknowns")
  });
}

async function handleResearchQueue(request) {
  const scope = String(queryValue(request.url, "scope") || "ALL").toUpperCase();
  const rows = await readTable(RUNTIME_SHEET_ID, "Research Autopilot", "queue_rank", "Q");
  const filtered = rows
    .filter((r) => scope === "ALL" || String(r.recommended_lane || "").toUpperCase() === scope || String(r.admission_state || "").toUpperCase() === scope)
    .sort((a, b) => (parseNumber(a.queue_rank) || 9999) - (parseNumber(b.queue_rank) || 9999));
  return json({
    scope,
    ordered_existing_eligible_work: filtered.map((r) => ({
      queue_rank: parseNumber(r.queue_rank),
      firm_id: r.firm_id,
      firm_name: r.firm_name,
      strict_distance: parseNumber(r.strict_distance),
      primary_blocker: r.primary_blocker || null,
      lane: r.recommended_lane || null,
      next_action: r.next_action || null,
      admission_state: r.admission_state || null,
      trigger: r.reopen_trigger || null,
      saturation_state: r.saturation_state || null,
      contradiction_open: r.contradiction_open || null
    })),
    lane: scope,
    trigger: "EXISTING_ELIGIBLE_WORK_ONLY",
    stop_rules_preserved: true,
    saturation_preserved: true,
    provenance: { workbook: "AIO Decision Intelligence — Runtime v1", sheet: "Research Autopilot" },
    ...contractMeta("GET research-queue")
  });
}

async function routeRequest(request, method, segments) {
  const route = segments.join("/");
  const routeKey = `${method} ${route}`;
  if (!CONTRACT.has(routeKey)) return fail(404, "ENDPOINT_NOT_IN_FROZEN_CONTRACT", { requested: routeKey, contract_frozen_at: CONTRACT_FROZEN_AT });
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;

  const rate = enforceRateLimit(auth.subject || "authenticated", routeKey);
  const rateHeaders = {
    "x-aio-rate-limit-state": rate.policy.state,
    "x-aio-rate-limit-bounded": String(rate.policy.bounded),
    ...(rate.policy.bounded ? {
      "x-ratelimit-limit": String(rate.policy.max_requests),
      "x-ratelimit-remaining": String(rate.remaining),
      "x-ratelimit-reset": String(Math.ceil(rate.resetAt / 1000))
    } : {})
  };
  if (!rate.ok) return fail(429, "RATE_LIMIT_EXCEEDED", { policy: rate.policy, ...contractMeta(routeKey) });

  try {
    const body = method === "POST" ? await bodyJson(request) : {};
    let response;
    if (routeKey === "GET decision/readiness") response = await handleReadiness(request);
    else if (routeKey === "GET rule-dna") response = await handleRuleDna(request);
    else if (routeKey === "POST compatibility") response = await handleCompatibility(request, body);
    else if (routeKey === "POST scenario") response = await handleScenario(request, body);
    else if (routeKey === "POST portfolio") response = await handlePortfolio(request, body);
    else if (routeKey === "GET explain-ranking") response = await handleExplainRanking(request);
    else if (routeKey === "GET changes") response = await handleChanges(request);
    else if (routeKey === "POST passport") response = await handlePassport(auth, body);
    else if (routeKey === "GET digital-twin") response = await handleDigitalTwin(request);
    else if (routeKey === "GET unknowns") response = await handleUnknowns(request);
    else if (routeKey === "GET research-queue") response = await handleResearchQueue(request);
    else response = fail(404, "ENDPOINT_NOT_IMPLEMENTED");
    const h = new Headers(response.headers);
    Object.entries(rateHeaders).forEach(([k, v]) => h.set(k, v));
    h.set("x-aio-rate-limit-policy-approved", String(rate.policy.bounded));
    const text = await response.text();
    return new Response(text, { status: response.status, headers: h });
  } catch (error) {
    return fail(503, error?.code || "DECISION_API_BACKEND_UNAVAILABLE", {
      reason: String(error?.message || error),
      route: routeKey,
      rate_limit_policy: rate.policy,
      ...contractMeta(routeKey)
    });
  }
}

export async function GET(request, { params }) {
  const { segments = [] } = await params;
  return routeRequest(request, "GET", segments);
}

export async function POST(request, { params }) {
  const { segments = [] } = await params;
  return routeRequest(request, "POST", segments);
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "cache-control": "no-store",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "authorization, content-type",
      "x-aio-api-version": API_VERSION,
      "x-aio-contract-version": CONTRACT_VERSION
    }
  });
}
