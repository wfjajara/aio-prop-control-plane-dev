import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUTH_BASE = "https://ep-odd-queen-ac6cph0i.neonauth.sa-east-1.aws.neon.tech/aio_prop_auth_preview/auth";
const DATA_API = "https://ep-odd-queen-ac6cph0i.apirest.sa-east-1.aws.neon.tech/aio_prop_control_dev/rest/v1";
const TRUSTED_ORIGIN = "https://aio-prop-control-plane-dev-git-p-e27e1c-wfjajara-2123s-projects.vercel.app";
const TENANT_A = "82b1109c-cfac-407b-a722-b80c1255732e";
const TENANT_B = "190b78ac-28ee-45b1-ad9c-35b6dd90af59";

function json(body, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
function parseJson(text) { try { return JSON.parse(text); } catch { return text; } }
function safeText(text) { return String(text || "").slice(0, 240); }
function cookieHeader(res) {
  const values = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  const raw = values.length ? values : (res.headers.get("set-cookie") ? [res.headers.get("set-cookie")] : []);
  return raw.map((v) => String(v).split(";", 1)[0]).join("; ");
}
function jwtPayload(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(Buffer.from(part, "base64").toString("utf8"));
  } catch { return {}; }
}
async function authJson(path, options = {}) {
  const res = await fetch(`${AUTH_BASE}${path}`, { ...options, headers: { origin: TRUSTED_ORIGIN, accept: "application/json", ...(options.headers || {}) }, redirect: "manual", cache: "no-store" });
  const text = await res.text();
  return { res, text, data: parseJson(text) };
}
async function createRealSession(slot) {
  const nonce = crypto.randomBytes(8).toString("hex");
  const email = `aio-wave2-${slot.toLowerCase()}-${Date.now()}-${nonce}@example.test`;
  const password = `W2!${crypto.randomBytes(20).toString("base64url")}a1`;
  const sign = await authJson("/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: `AIO Wave2 Tenant ${slot}`, email, password }) });
  if (!sign.res.ok) throw new Error(`SIGNUP_${slot}_${sign.res.status}:${safeText(sign.text)}`);
  const cookie = cookieHeader(sign.res);
  if (!cookie) throw new Error(`SESSION_COOKIE_${slot}_MISSING`);
  let tokenResp = await authJson("/token", { headers: { cookie } });
  let token = tokenResp.data && typeof tokenResp.data === "object" ? tokenResp.data.token : null;
  if (!token) {
    const sessionResp = await authJson("/get-session", { headers: { cookie } });
    token = sessionResp.res.headers.get("set-auth-jwt") || null;
    if (!token) throw new Error(`JWT_${slot}_MISSING token=${tokenResp.res.status} session=${sessionResp.res.status}`);
  }
  const claims = jwtPayload(token);
  return { token, cookie, subject: claims.sub || null, role: claims.role || null, email };
}
async function rpc(token, name, body) {
  const res = await fetch(`${DATA_API}/rpc/${encodeURIComponent(name)}`, { method: "POST", headers: { authorization: `Bearer ${token}`, accept: "application/json", "content-type": "application/json", "accept-profile": "api_a2", "content-profile": "api_a2", prefer: "return=representation" }, body: JSON.stringify(body || {}), cache: "no-store" });
  const text = await res.text();
  return { ok: res.ok, status: res.status, data: parseJson(text), text };
}
async function getTable(token, table, query = "") {
  const res = await fetch(`${DATA_API}/${encodeURIComponent(table)}${query ? `?${query}` : ""}`, { headers: { authorization: `Bearer ${token}`, accept: "application/json", "accept-profile": "api_a2" }, cache: "no-store" });
  const text = await res.text();
  return { ok: res.ok, status: res.status, data: parseJson(text), text };
}
function record(value) { return Array.isArray(value) ? value[0] : value; }

export async function GET() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "preview") return json({ status: "PREVIEW_ONLY", fail_closed: true }, 404);
  const runId = `W2AUTH-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  try {
    const a = await createRealSession("A");
    const b = await createRealSession("B");
    if (!a.subject || !b.subject || a.subject === b.subject) throw new Error("DISTINCT_AUTH_SUBJECTS_REQUIRED");
    const bindA = await rpc(a.token, "preview_test_bind_tenant", { p_slot: "A" });
    const bindB = await rpc(b.token, "preview_test_bind_tenant", { p_slot: "B" });
    if (!bindA.ok || !bindB.ok) throw new Error(`TENANT_BIND_FAILED A=${bindA.status} B=${bindB.status} ${safeText(bindA.text)} ${safeText(bindB.text)}`);

    const key = `wave2-${runId}`;
    const put1 = await rpc(a.token, "cockpit_profile_put", { p_tenant_id: TENANT_A, p_profile_key: key, p_payload: { run_id: runId, step: 1 }, p_expected_version: null });
    const v1 = Number(record(put1.data)?.version || 0);
    const put2 = await rpc(a.token, "cockpit_profile_put", { p_tenant_id: TENANT_A, p_profile_key: key, p_payload: { run_id: runId, step: 2 }, p_expected_version: v1 || null });
    const v2 = Number(record(put2.data)?.version || 0);
    const conflict = await rpc(a.token, "cockpit_profile_put", { p_tenant_id: TENANT_A, p_profile_key: key, p_payload: { run_id: runId, step: 999 }, p_expected_version: v1 || 1 });
    const readback = await rpc(a.token, "cockpit_profile_get", { p_tenant_id: TENANT_A, p_profile_key: key });
    const rb = record(readback.data);
    const gateVersion = Boolean(put1.ok && put2.ok && readback.ok && v1 >= 1 && v2 > v1 && !conflict.ok && /VERSION_CONFLICT/i.test(conflict.text) && Number(rb?.version) === v2 && Number(rb?.payload?.step) === 2);

    const observedAt = new Date().toISOString();
    const passport = await rpc(a.token, "passport_append", { p_tenant_id: TENANT_A, p_firm_id: "W2-FIRM", p_program_id: "W2-PROGRAM", p_decision_state: "TEST_OBSERVED", p_payload: { run_id: runId }, p_snapshot_version: runId, p_content_sha256: null });
    const outcome = await rpc(a.token, "outcome_append", { p_tenant_id: TENANT_A, p_firm_id: "W2-FIRM", p_program_id: "W2-PROGRAM", p_observed_outcome: "TEST_OBSERVED", p_payload: { run_id: runId }, p_observed_at: observedAt });
    const lifecycle = await rpc(a.token, "lifecycle_append", { p_tenant_id: TENANT_A, p_firm_id: "W2-FIRM", p_program_id: "W2-PROGRAM", p_lifecycle_stage: "PURCHASED", p_previous_stage: null, p_payload: { run_id: runId }, p_observed_at: observedAt });
    const gateAppend = Boolean(passport.ok && outcome.ok && lifecycle.ok && record(passport.data)?.subject_id === a.subject && record(outcome.data)?.subject_id === a.subject && record(lifecycle.data)?.subject_id === a.subject);

    const crossReadAB = await rpc(a.token, "cockpit_profile_get", { p_tenant_id: TENANT_B, p_profile_key: key });
    const crossWriteAB = await rpc(a.token, "cockpit_profile_put", { p_tenant_id: TENANT_B, p_profile_key: key, p_payload: { run_id: runId, illegal: true }, p_expected_version: null });
    const crossReadBA = await rpc(b.token, "cockpit_profile_get", { p_tenant_id: TENANT_A, p_profile_key: key });
    const crossWriteBA = await rpc(b.token, "cockpit_profile_put", { p_tenant_id: TENANT_A, p_profile_key: key, p_payload: { run_id: runId, illegal: true }, p_expected_version: null });
    const gateIsolation = Boolean(crossReadAB.ok && Array.isArray(crossReadAB.data) && crossReadAB.data.length === 0 && !crossWriteAB.ok && crossReadBA.ok && Array.isArray(crossReadBA.data) && crossReadBA.data.length === 0 && !crossWriteBA.ok);

    const entA = await getTable(a.token, "decision_pro_entitlements", `tenant_id=eq.${encodeURIComponent(TENANT_A)}&select=tenant_id,entitlement_key,effective_value`);
    const entBTriesA = await getTable(b.token, "decision_pro_entitlements", `tenant_id=eq.${encodeURIComponent(TENANT_A)}&select=tenant_id,entitlement_key,effective_value`);
    const aRows = Array.isArray(entA.data) ? entA.data : [];
    const bRows = Array.isArray(entBTriesA.data) ? entBTriesA.data : [];
    const gateEntitlement = Boolean(entA.ok && aRows.length === 8 && aRows.every((r) => r.effective_value === true) && entBTriesA.ok && bRows.length === 0);
    const gates = { optimistic_version_conflict_readback: gateVersion, append_only_remote_roundtrip: gateAppend, tenant_isolation_A_B: gateIsolation, decision_pro_entitlement: gateEntitlement };
    const pass = Object.values(gates).every(Boolean);
    return json({ status: pass ? "PC_WAVE2_AUTH_CLOSURE_4_OF_4_PASS" : "PC_WAVE2_AUTH_CLOSURE_GATE_FAIL", run_id: runId, sessions: { distinct: a.subject !== b.subject, count: 2, roles: [a.role, b.role], subjects_present: Boolean(a.subject && b.subject) }, tenant_bind: { a: bindA.ok, b: bindB.ok }, gates, diagnostics: { version: { put1_status: put1.status, put1_text: safeText(put1.text), put2_status: put2.status, put2_text: safeText(put2.text), v1, v2, conflict_status: conflict.status, conflict_text: safeText(conflict.text), readback_status: readback.status, readback_text: safeText(readback.text), readback_version: Number(rb?.version || 0), readback_step: rb?.payload?.step ?? null }, append: { passport: passport.status, passport_text: safeText(passport.text), outcome: outcome.status, outcome_text: safeText(outcome.text), lifecycle: lifecycle.status, lifecycle_text: safeText(lifecycle.text) }, isolation: { a_read_b: crossReadAB.status, a_read_b_text: safeText(crossReadAB.text), a_write_b: crossWriteAB.status, a_write_b_text: safeText(crossWriteAB.text), b_read_a: crossReadBA.status, b_read_a_text: safeText(crossReadBA.text), b_write_a: crossWriteBA.status, b_write_a_text: safeText(crossWriteBA.text) }, entitlement: { tenant_a_rows: aRows.length, tenant_b_cross_rows: bRows.length } }, fail_closed: !pass, a3: "NOT_STARTED" }, pass ? 200 : 409);
  } catch (error) {
    return json({ status: "PC_WAVE2_AUTH_CLOSURE_ERROR", reason: String(error?.message || error), fail_closed: true, a3: "NOT_STARTED" }, 500);
  }
}
