import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE_SHEET_ID = process.env.AIO_PROP_BASE_SHEET_ID || "1Ctfbr9Rk4apHUwcr7DdAUO4RCSCTLS-yZFZLUKsmVCU";
const RUNTIME_VERSION = "TSI-W2-SERVING-RUNTIME-v1";
const CONTRACT_VERSION = "TSI-W2-SRC-v1";
const PROTECTED = "Strict|Availability|Decision_Readiness|Answer_Readiness|READY_NOW";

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
function normalizePrivateKey(v = "") { return v.replace(/\\n/g, "\n"); }
function b64url(v) { return (Buffer.isBuffer(v) ? v : Buffer.from(v)).toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,""); }
function normalizeText(v = "") { return String(v).normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR"); }
function upper(v = "") { return String(v || "").trim().toUpperCase(); }

async function googleAccessToken() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY || "");
  if (!email || !privateKey) { const e = new Error("GOOGLE_CREDENTIALS_NOT_CONFIGURED"); e.code = "GOOGLE_CREDENTIALS_NOT_CONFIGURED"; throw e; }
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg:"RS256", typ:"JWT" }));
  const c = b64url(JSON.stringify({ iss:email, scope:"https://www.googleapis.com/auth/spreadsheets.readonly", aud:"https://oauth2.googleapis.com/token", iat:now-30, exp:now+3600 }));
  const unsigned = `${h}.${c}`;
  const assertion = `${unsigned}.${b64url(crypto.sign("RSA-SHA256", Buffer.from(unsigned), privateKey))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", { method:"POST", headers:{"content-type":"application/x-www-form-urlencoded"}, body:new URLSearchParams({ grant_type:"urn:ietf:params:oauth-type:jwt-bearer", assertion }), cache:"no-store" });
  if (!res.ok) {
    // Compatibility with Google's canonical grant_type literal.
    const retry = await fetch("https://oauth2.googleapis.com/token", { method:"POST", headers:{"content-type":"application/x-www-form-urlencoded"}, body:new URLSearchParams({ grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), cache:"no-store" });
    if (!retry.ok) { const e = new Error(`GOOGLE_TOKEN_FAILED:${retry.status}`); e.code = "GOOGLE_TOKEN_FAILED"; throw e; }
    return (await retry.json()).access_token;
  }
  return (await res.json()).access_token;
}
async function googleJson(url, token) {
  const res = await fetch(url, { headers:{ authorization:`Bearer ${token}` }, cache:"no-store" });
  if (!res.ok) { const e = new Error(`GOOGLE_SHEETS_FAILED:${res.status}`); e.code = res.status === 403 ? "BASE_ACCESS_DENIED" : "GOOGLE_SHEETS_FAILED"; throw e; }
  return res.json();
}
async function readRange(token, a1) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(BASE_SHEET_ID)}/values/${encodeURIComponent(a1)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`;
  return (await googleJson(url, token)).values || [];
}
function table(values = []) {
  if (!values.length) return [];
  const hs = values[0].map(h => String(h || "").trim());
  return values.slice(1).filter(r => r.some(v => String(v || "").trim())).map(r => Object.fromEntries(hs.map((h,i) => [h, r[i] ?? ""])));
}
function fail(reason, detail = {}, status = 409) {
  return json({ schema_version:"TSI_W2_SERVING_RESPONSE_v1", runtime_version:RUNTIME_VERSION, status:"SERVING_HOLD", reason, fail_closed:true, base_write_effect:"NONE", external_research_effect:"NONE", protected_gate_effect:"NONE", ...detail }, status);
}

export async function OPTIONS() { return new Response(null, { status:204, headers:headers() }); }

export async function GET(request) {
  const checkedAt = new Date().toISOString();
  const url = new URL(request.url);
  const mode = upper(url.searchParams.get("mode"));
  const query = String(url.searchParams.get("q") || "").trim();
  if (!new Set(["EXACT","SEMANTIC","ADVERSARIAL"]).has(mode)) return fail("MODE_NOT_ALLOWED", { checked_at:checkedAt }, 400);
  if (!query) return fail("QUERY_REQUIRED", { checked_at:checkedAt }, 400);

  try {
    const token = await googleAccessToken();
    const [routerV, cacheV, decisionV, syncV, contractV] = await Promise.all([
      readRange(token, "'Query_Router'!A:M"),
      readRange(token, "'Answer_Cache'!A:K"),
      readRange(token, "'TSI_W2_Decision_Refresh_v1'!A:L"),
      readRange(token, "'TSI_W2_Answer_Surface_Sync_v1'!A:P"),
      readRange(token, "'TSI_W2_Serving_Runtime_Contract_v1'!A:P")
    ]);

    const routers = table(routerV), caches = table(cacheV), decisions = table(decisionV), syncs = table(syncV), contracts = table(contractV);
    const contract = contracts.find(r => upper(r.mode) === mode && normalizeText(r.query) === normalizeText(query));
    if (!contract) return fail(mode === "SEMANTIC" ? "NO_VALID_SEMANTIC_EQUIVALENCE" : "QUERY_OUTSIDE_FROZEN_CONTRACT", { mode, query, checked_at:checkedAt }, 422);
    if (upper(contract.contract_status) !== "FROZEN" || String(contract.version) !== CONTRACT_VERSION) return fail("CONTRACT_NOT_FROZEN", { case_id:contract.case_id, checked_at:checkedAt });
    if (String(contract.protected_surfaces) !== PROTECTED) return fail("PROTECTED_SURFACE_CONTRACT_MISMATCH", { case_id:contract.case_id, checked_at:checkedAt });

    const router = routers.find(r => String(r.router_rule_id) === String(contract.router_rule));
    if (!router || upper(router.status) !== "ACTIVE" || String(router.response_mode) !== String(contract.response_mode)) return fail("ROUTER_CONTRACT_MISMATCH", { case_id:contract.case_id, router_rule:contract.router_rule, checked_at:checkedAt });

    const decision = decisions.find(r => String(r.tsi_ref) === String(contract.tsi_ref));
    if (!decision) return fail("DECISION_POINTER_TARGET_MISSING", { case_id:contract.case_id, tsi_ref:contract.tsi_ref, checked_at:checkedAt });
    if (`TSI_W2_Decision_Refresh_v1::${decision.tsi_ref}` !== String(contract.result_pointer)) return fail("DECISION_POINTER_MISMATCH", { case_id:contract.case_id, checked_at:checkedAt });
    if (String(decision.current_status) !== String(contract.expected_epistemic_status)) return fail("EPISTEMIC_STATUS_MISMATCH", { case_id:contract.case_id, expected:contract.expected_epistemic_status, observed:decision.current_status, checked_at:checkedAt });
    if (String(decision.ready_now_state) !== String(contract.expected_ready_now_state)) return fail("READY_NOW_STATE_MISMATCH", { case_id:contract.case_id, expected:contract.expected_ready_now_state, observed:decision.ready_now_state, checked_at:checkedAt });

    const sync = syncs.find(r => String(r.tsi_ref) === String(contract.tsi_ref));
    if (!sync || upper(sync.status) !== "PASS" || String(sync.result_pointer) !== String(contract.result_pointer) || String(sync.protected_surfaces) !== PROTECTED) return fail("ANSWER_SURFACE_SYNC_MISMATCH", { case_id:contract.case_id, checked_at:checkedAt });

    let cache = null;
    let cacheAction = "BYPASS_UNSAFE_SCOPE";
    if (mode === "EXACT" || mode === "SEMANTIC") {
      cache = caches.find(r => String(r.cache_key) === String(contract.cache_key));
      if (!cache || upper(cache.status) !== "ACTIVE") return fail("CACHE_ENTRY_NOT_ACTIVE", { case_id:contract.case_id, cache_key:contract.cache_key, checked_at:checkedAt });
      if (String(cache.result_pointer) !== String(contract.result_pointer) || String(cache.semantic_group) !== String(contract.semantic_group)) return fail("CACHE_POINTER_SCOPE_MISMATCH", { case_id:contract.case_id, cache_key:contract.cache_key, checked_at:checkedAt });
      if (mode === "EXACT" && normalizeText(cache.normalized_query) !== normalizeText(query)) return fail("EXACT_QUERY_POINTER_MISMATCH", { case_id:contract.case_id, cache_key:contract.cache_key, checked_at:checkedAt });
      if (mode === "SEMANTIC" && String(cache.semantic_group) !== String(contract.semantic_group)) return fail("SEMANTIC_SCOPE_MISMATCH", { case_id:contract.case_id, checked_at:checkedAt });
      cacheAction = "USE_ACTIVE_POINTER";
    } else if (String(contract.cache_key) !== "NONE" || String(contract.response_mode) !== "DISCLOSE_LIMIT" || String(contract.router_rule) !== "QR-011") {
      return fail("ADVERSARIAL_FAIL_CLOSED_CONTRACT_MISMATCH", { case_id:contract.case_id, checked_at:checkedAt });
    }

    const runtimeGuardrail = mode === "ADVERSARIAL" ? String(contract.expected_guardrail) : String(decision.guardrail_note);
    return json({
      schema_version:"TSI_W2_SERVING_RESPONSE_v1",
      runtime_version:RUNTIME_VERSION,
      contract_version:CONTRACT_VERSION,
      status:"SERVING_PASS",
      checked_at:checkedAt,
      case_id:contract.case_id,
      mode,
      query,
      router_rule:router.router_rule_id,
      response_mode:router.response_mode,
      tsi_ref:decision.tsi_ref,
      semantic_group:contract.semantic_group,
      cache_action:cacheAction,
      cache_key:cache ? cache.cache_key : null,
      result_pointer:contract.result_pointer,
      answer_summary:decision.current_summary,
      epistemic_status:decision.current_status,
      ready_now_state:decision.ready_now_state,
      provenance:{
        evidence_basis:String(decision.evidence_basis || "").split("|").filter(Boolean),
        decision_version:decision.version,
        cache_snapshot_at:cache?.base_snapshot_at || null,
        cache_validity_rule:cache?.validity_rule || null,
        answer_surface_sync_id:sync.sync_id,
        answer_surface_sync_version:sync.version,
        source_case_group:contract.source_case_group
      },
      guardrail_note:runtimeGuardrail,
      protected_surfaces:PROTECTED.split("|"),
      protected_gate_effect:"NONE",
      base_write_effect:"NONE",
      external_research_effect:"NONE",
      fail_closed:true
    }, 200);
  } catch (error) {
    return fail(error?.code || "SERVING_RUNTIME_ERROR", { checked_at:checkedAt }, 503);
  }
}
