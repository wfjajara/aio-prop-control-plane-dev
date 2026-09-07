import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE = process.env.AIO_E2E_BASE_URL || 'http://127.0.0.1:3000';
const TENANT_A = '82b1109c-cfac-407b-a722-b80c1255732e';
const TENANT_B = '190b78ac-28ee-45b1-ad9c-35b6dd90af59';
const RUN_ID = `W2BROWSER-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function openIdentity(browser, slot) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ url: `${BASE}/aio-prop-a2-client-v1.js` });
  const email = `aio-wave2-browser-${slot.toLowerCase()}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}@example.test`;
  const password = `W2!${crypto.randomBytes(18).toString('base64url')}a1`;

  const session = await page.evaluate(async ({ email, password, slot }) => {
    const signup = await fetch('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: `AIO Wave2 Browser Tenant ${slot}`, email, password })
    });
    const signupText = await signup.text();
    if (!signup.ok) return { ok: false, step: 'signup', status: signup.status, text: signupText.slice(0, 220) };

    let token = null;
    const tok = await fetch('/api/auth/token', { headers: { accept: 'application/json' } });
    const tokText = await tok.text();
    try { token = JSON.parse(tokText)?.token || null; } catch {}
    if (!token) {
      const sess = await fetch('/api/auth/get-session', { headers: { accept: 'application/json' } });
      token = sess.headers.get('set-auth-jwt');
    }
    if (!token) return { ok: false, step: 'token', status: tok.status, text: tokText.slice(0, 220) };

    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    window.__AIO_W2_TOKEN = token;
    window.__AIO_W2_CLIENT = window.AIOPropA2.createClient({
      baseUrl: location.origin + '/api/a2',
      getAccessToken: async () => window.__AIO_W2_TOKEN
    });
    return { ok: true, subject: payload.sub || null, role: payload.role || null, clientVersion: window.AIOPropA2.version };
  }, { email, password, slot });

  assert(session.ok, `AUTH_${slot}_FAILED ${JSON.stringify(session)}`);
  assert(session.subject, `AUTH_${slot}_SUBJECT_MISSING`);
  return { context, page, session };
}

async function raw(page, resource, method, payload, query) {
  return page.evaluate(async ({ resource, method, payload, query }) => {
    return window.__AIO_W2_CLIENT.rawRequest(resource, method, payload, query || null);
  }, { resource, method, payload, query });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  let A, B;
  try {
    A = await openIdentity(browser, 'A');
    B = await openIdentity(browser, 'B');
    assert(A.session.subject !== B.session.subject, 'DISTINCT_AUTH_SUBJECTS_REQUIRED');
    assert(A.session.clientVersion === 'A2-FRONTEND-CUTOVER-v1.1', `CLIENT_VERSION_A ${A.session.clientVersion}`);
    assert(B.session.clientVersion === 'A2-FRONTEND-CUTOVER-v1.1', `CLIENT_VERSION_B ${B.session.clientVersion}`);

    const bindA = await raw(A.page, 'preview_test_bind_tenant', 'POST', { p_slot: 'A' });
    const bindB = await raw(B.page, 'preview_test_bind_tenant', 'POST', { p_slot: 'B' });
    assert(bindA.ok && bindB.ok, `TENANT_BIND_FAILED A=${JSON.stringify(bindA)} B=${JSON.stringify(bindB)}`);

    const profileKey = `wave2-${RUN_ID}`;
    const version = await A.page.evaluate(async ({ tenant, profileKey, runId }) => {
      const c = window.__AIO_W2_CLIENT;
      const p1 = await c.putCockpitProfile(tenant, profileKey, { run_id: runId, step: 1 }, null);
      const r1 = Array.isArray(p1.data) ? p1.data[0] : p1.data;
      const v1 = Number(r1?.version || 0);
      const p2 = await c.putCockpitProfile(tenant, profileKey, { run_id: runId, step: 2 }, v1);
      const r2 = Array.isArray(p2.data) ? p2.data[0] : p2.data;
      const v2 = Number(r2?.version || 0);
      const stale = await c.putCockpitProfile(tenant, profileKey, { run_id: runId, step: 999 }, v1);
      const rb = await c.getCockpitProfile(tenant, profileKey);
      const rr = Array.isArray(rb.data) ? rb.data[0] : rb.data;
      return { p1, p2, stale, rb, v1, v2, readbackVersion: Number(rr?.version || 0), readbackStep: rr?.payload?.step ?? null };
    }, { tenant: TENANT_A, profileKey, runId: RUN_ID });
    const gateVersion = version.p1.ok && version.p1.persistence === 'REMOTE' && version.p2.ok && version.p2.persistence === 'REMOTE' && version.v1 >= 1 && version.v2 > version.v1 && version.stale.ok === false && version.stale.persistence === 'NONE' && version.readbackVersion === version.v2 && version.readbackStep === 2;
    assert(gateVersion, `VERSION_GATE_FAILED ${JSON.stringify(version)}`);

    const append = await A.page.evaluate(async ({ tenant, runId }) => {
      const c = window.__AIO_W2_CLIENT;
      const observed_at = new Date().toISOString();
      const passport = await c.appendDecisionPassport(tenant, { firm_id: 'W2-FIRM', program_id: 'W2-PROGRAM', decision_state: 'TEST_OBSERVED', payload: { run_id: runId }, snapshot_version: runId });
      const outcome = await c.appendOutcome(tenant, { firm_id: 'W2-FIRM', program_id: 'W2-PROGRAM', observed_outcome: 'TEST_OBSERVED', payload: { run_id: runId }, observed_at });
      const lifecycle = await c.appendLifecycle(tenant, { firm_id: 'W2-FIRM', program_id: 'W2-PROGRAM', lifecycle_stage: 'PURCHASED', previous_stage: null, payload: { run_id: runId }, observed_at });
      const mutationAttempt = await fetch('/api/a2/outcome_append', { method: 'PATCH', headers: { authorization: 'Bearer ' + window.__AIO_W2_TOKEN, 'content-type': 'application/json' }, body: '{}' });
      return { passport, outcome, lifecycle, mutationStatus: mutationAttempt.status };
    }, { tenant: TENANT_A, runId: RUN_ID });
    const gateAppend = [append.passport, append.outcome, append.lifecycle].every((x) => x.ok && x.persistence === 'REMOTE' && x.unsynced === false) && append.mutationStatus >= 400;
    assert(gateAppend, `APPEND_GATE_FAILED ${JSON.stringify(append)}`);

    const isolation = {
      aReadB: await A.page.evaluate(async ({ tenant, key }) => window.__AIO_W2_CLIENT.getCockpitProfile(tenant, key), { tenant: TENANT_B, key: profileKey }),
      aWriteB: await A.page.evaluate(async ({ tenant, key, runId }) => window.__AIO_W2_CLIENT.putCockpitProfile(tenant, key, { run_id: runId, illegal: true }, null), { tenant: TENANT_B, key: profileKey, runId: RUN_ID }),
      bReadA: await B.page.evaluate(async ({ tenant, key }) => window.__AIO_W2_CLIENT.getCockpitProfile(tenant, key), { tenant: TENANT_A, key: profileKey }),
      bWriteA: await B.page.evaluate(async ({ tenant, key, runId }) => window.__AIO_W2_CLIENT.putCockpitProfile(tenant, key, { run_id: runId, illegal: true }, null), { tenant: TENANT_A, key: profileKey, runId: RUN_ID })
    };
    const emptyRemote = (x) => x.ok && x.persistence === 'REMOTE' && Array.isArray(x.data) && x.data.length === 0;
    const blockedWrite = (x) => x.ok === false && x.persistence === 'NONE' && x.fail_closed === true;
    const gateIsolation = emptyRemote(isolation.aReadB) && emptyRemote(isolation.bReadA) && blockedWrite(isolation.aWriteB) && blockedWrite(isolation.bWriteA);
    assert(gateIsolation, `ISOLATION_GATE_FAILED ${JSON.stringify(isolation)}`);

    const entA = await A.page.evaluate(async () => window.__AIO_W2_CLIENT.getDecisionProEntitlements());
    const entB = await B.page.evaluate(async () => window.__AIO_W2_CLIENT.getDecisionProEntitlements());
    const rowsA = Array.isArray(entA.data) ? entA.data : [];
    const rowsB = Array.isArray(entB.data) ? entB.data : [];
    const gateEntitlement = entA.ok && entA.entitlement_state === 'REMOTE_VERIFIED' && rowsA.length === 8 && rowsA.every((r) => r.effective_value === true) && entB.ok && entB.entitlement_state === 'REMOTE_VERIFIED' && rowsB.length === 0;
    assert(gateEntitlement, `ENTITLEMENT_GATE_FAILED A=${JSON.stringify(entA)} B=${JSON.stringify(entB)}`);

    const result = {
      status: 'PC_WAVE2_AUTH_CLOSURE_4_OF_4_PASS',
      run_id: RUN_ID,
      browser: 'chromium',
      client_version: A.session.clientVersion,
      sessions: { count: 2, distinct_subjects: true, roles: [A.session.role, B.session.role] },
      gates: {
        optimistic_version_conflict_readback: true,
        append_only_remote_roundtrip: true,
        tenant_isolation_A_B: true,
        decision_pro_entitlement: true
      },
      diagnostics: {
        version: { v1: version.v1, v2: version.v2, stale_status: version.stale.status, readback_version: version.readbackVersion, readback_step: version.readbackStep },
        append: { passport: append.passport.status, outcome: append.outcome.status, lifecycle: append.lifecycle.status, mutation_attempt_status: append.mutationStatus },
        isolation: { a_read_b: isolation.aReadB.status, a_write_b: isolation.aWriteB.status, b_read_a: isolation.bReadA.status, b_write_a: isolation.bWriteA.status },
        entitlement: { tenant_a_rows: rowsA.length, tenant_b_rows: rowsB.length }
      },
      a3: 'NOT_STARTED'
    };
    console.log(JSON.stringify(result));
  } finally {
    await A?.context?.close().catch(() => {});
    await B?.context?.close().catch(() => {});
    await browser.close();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ status: 'PC_WAVE2_AUTH_CLOSURE_BROWSER_FAIL', reason: String(error?.message || error), a3: 'NOT_STARTED' }));
  process.exit(1);
});
