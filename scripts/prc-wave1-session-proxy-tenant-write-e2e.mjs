import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE = process.env.AIO_E2E_BASE_URL || 'https://aio-prop-control-plane-dev.vercel.app';
const TENANT_A = 'bc80db39-e526-4a21-9819-78deaa09bb6a';
const TENANT_B = '907c4a33-17a6-4aed-9942-a4b3df8aa3fb';
const RUN_ID = `PRC-W1-SPTW-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function rec(value) {
  return Array.isArray(value) ? value[0] : value;
}

async function openFixture(browser, slot, tenant) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const sessionRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/a2-session/')) {
      const headers = request.headers();
      sessionRequests.push({
        method: request.method(),
        url: request.url(),
        authorization: headers.authorization || null
      });
    }
  });

  const nonce = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
  const email = `aio-prc-w1-${slot.toLowerCase()}-${nonce}@example.com`;
  const password = `P4G!${crypto.randomBytes(18).toString('base64url')}a1`;
  await page.goto(`${BASE}/auth-bridge`, { waitUntil: 'domcontentloaded', timeout: 120000 });

  const setup = await page.evaluate(async ({ email, password, slot, tenant }) => {
    async function parse(res) {
      const text = await res.text();
      let data = text;
      try { data = JSON.parse(text); } catch {}
      return { ok: res.ok, status: res.status, data, text };
    }

    const signup = await parse(await fetch('/api/auth/sign-up/email', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: `PRC Wave1 Fixture ${slot}`, email, password })
    }));
    if (!signup.ok) return { ok: false, step: 'signup', signup };

    let token = null;
    const tokenResponse = await fetch('/api/auth/token', {
      method: 'GET', credentials: 'include', headers: { accept: 'application/json' }, cache: 'no-store'
    });
    const tokenText = await tokenResponse.text();
    try { token = JSON.parse(tokenText)?.token || null; } catch {}
    if (!token) {
      const sessionResponse = await fetch('/api/auth/get-session', {
        method: 'GET', credentials: 'include', headers: { accept: 'application/json' }, cache: 'no-store'
      });
      token = sessionResponse.headers.get('set-auth-jwt');
    }
    if (!token) return { ok: false, step: 'token', token_status: tokenResponse.status, token_text: tokenText.slice(0, 220) };

    const bind = await parse(await fetch('/api/a2/preview_test_bind_tenant', {
      method: 'POST',
      credentials: 'include',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        prefer: 'return=representation'
      },
      body: JSON.stringify({ p_slot: slot })
    }));
    if (!bind.ok) return { ok: false, step: 'bind', bind };

    const session = await parse(await fetch('/api/a2-session/session_context', {
      method: 'POST', credentials: 'include', cache: 'no-store'
    }));
    const memberships = Array.isArray(session.data?.memberships) ? session.data.memberships : [];
    const tenantBound = memberships.some((m) => String(m.tenant_id) === tenant);
    return { ok: session.ok && session.data?.authenticated === true && tenantBound, step: 'session', session, memberships, tenantBound };
  }, { email, password, slot, tenant });

  assert(setup.ok, `FIXTURE_${slot}_SETUP_FAILED ${JSON.stringify(setup)}`);

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction((expectedTenant) => {
    const text = document.body.innerText || '';
    return text.includes('AUTHENTICATED') && text.includes(expectedTenant);
  }, tenant, { timeout: 30000 });

  const session = await page.evaluate(async () => {
    const res = await fetch('/api/a2-session/session_context', {
      method: 'POST', credentials: 'include', cache: 'no-store'
    });
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch {}
    return { ok: res.ok, status: res.status, data };
  });

  assert(session.ok && session.data?.authenticated === true, `SESSION_${slot}_FAILED ${JSON.stringify(session)}`);
  const memberships = Array.isArray(session.data?.memberships) ? session.data.memberships : [];
  assert(memberships.some((m) => String(m.tenant_id) === tenant), `TENANT_${slot}_NOT_BOUND ${JSON.stringify(memberships)}`);

  return { context, page, email, tenant, memberships, sessionRequests };
}

async function raw(page, resource, method, payload = null, query = null) {
  return page.evaluate(async ({ resource, method, payload, query }) => {
    const qs = query && typeof query === 'object' ? `?${new URLSearchParams(query).toString()}` : '';
    const res = await fetch(`/api/a2-session/${encodeURIComponent(resource)}${qs}`, {
      method,
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'prefer': 'return=representation' },
      body: method === 'POST' ? JSON.stringify(payload || {}) : undefined,
      cache: 'no-store'
    });
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch {}
    return { ok: res.ok, status: res.status, data, text };
  }, { resource, method, payload, query });
}

async function storageAudit(page) {
  return page.evaluate(() => {
    const values = [];
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        values.push({ key, value: store.getItem(key) || '' });
      }
    }
    const jwtLike = values.filter((x) => /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(x.value));
    const bearerLike = values.filter((x) => /Bearer\s+/i.test(x.value));
    return { item_count: values.length, jwt_like: jwtLike.map((x) => x.key), bearer_like: bearerLike.map((x) => x.key) };
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  let A, B;
  try {
    A = await openFixture(browser, 'A', TENANT_A);
    B = await openFixture(browser, 'B', TENANT_B);

    const profileKey = `prc-w1-${RUN_ID}`;
    const p1 = await raw(A.page, 'cockpit_profile_put', 'POST', {
      p_tenant_id: TENANT_A, p_profile_key: profileKey,
      p_payload: { run_id: RUN_ID, step: 1 }, p_expected_version: null
    });
    const v1 = Number(rec(p1.data)?.version || 0);
    const p2 = await raw(A.page, 'cockpit_profile_put', 'POST', {
      p_tenant_id: TENANT_A, p_profile_key: profileKey,
      p_payload: { run_id: RUN_ID, step: 2 }, p_expected_version: v1 || null
    });
    const v2 = Number(rec(p2.data)?.version || 0);
    const stale = await raw(A.page, 'cockpit_profile_put', 'POST', {
      p_tenant_id: TENANT_A, p_profile_key: profileKey,
      p_payload: { run_id: RUN_ID, step: 999 }, p_expected_version: v1 || 1
    });
    const rb = await raw(A.page, 'cockpit_profile_get', 'POST', {
      p_tenant_id: TENANT_A, p_profile_key: profileKey
    });
    const rr = rec(rb.data);
    const gateVersion = p1.ok && p2.ok && rb.ok && v1 >= 1 && v2 > v1 && !stale.ok && /VERSION_CONFLICT/i.test(stale.text) && Number(rr?.version) === v2 && Number(rr?.payload?.step) === 2;
    assert(gateVersion, `VERSION_GATE_FAILED ${JSON.stringify({p1,p2,stale,rb,v1,v2})}`);

    const observedAt = new Date().toISOString();
    const passport = await raw(A.page, 'passport_append', 'POST', {
      p_tenant_id: TENANT_A, p_firm_id: 'PRC-W1-FIRM', p_program_id: 'PRC-W1-PROGRAM',
      p_decision_state: 'TEST_OBSERVED', p_payload: { run_id: RUN_ID },
      p_snapshot_version: RUN_ID, p_content_sha256: '9e2ddb1ff9412ce8dd0722c775f21feac55a1c5c0ec6acf2f925e6604ff91ff1'
    });
    const outcome = await raw(A.page, 'outcome_append', 'POST', {
      p_tenant_id: TENANT_A, p_firm_id: 'PRC-W1-FIRM', p_program_id: 'PRC-W1-PROGRAM',
      p_observed_outcome: 'TEST_OBSERVED', p_payload: { run_id: RUN_ID }, p_observed_at: observedAt
    });
    const lifecycle = await raw(A.page, 'lifecycle_append', 'POST', {
      p_tenant_id: TENANT_A, p_firm_id: 'PRC-W1-FIRM', p_program_id: 'PRC-W1-PROGRAM',
      p_lifecycle_stage: 'PURCHASED', p_previous_stage: null,
      p_payload: { run_id: RUN_ID }, p_observed_at: observedAt
    });
    const mutationAttempt = await A.page.evaluate(async () => {
      const r = await fetch('/api/a2-session/outcome_append', {
        method: 'PATCH', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}'
      });
      return { status: r.status, text: (await r.text()).slice(0, 200) };
    });
    const gateAppend = passport.ok && outcome.ok && lifecycle.ok && mutationAttempt.status >= 400;
    assert(gateAppend, `APPEND_GATE_FAILED ${JSON.stringify({passport,outcome,lifecycle,mutationAttempt})}`);

    const isolation = {
      aReadB: await raw(A.page, 'cockpit_profile_get', 'POST', { p_tenant_id: TENANT_B, p_profile_key: profileKey }),
      aWriteB: await raw(A.page, 'cockpit_profile_put', 'POST', { p_tenant_id: TENANT_B, p_profile_key: profileKey, p_payload: { run_id: RUN_ID, illegal: true }, p_expected_version: null }),
      bReadA: await raw(B.page, 'cockpit_profile_get', 'POST', { p_tenant_id: TENANT_A, p_profile_key: profileKey }),
      bWriteA: await raw(B.page, 'cockpit_profile_put', 'POST', { p_tenant_id: TENANT_A, p_profile_key: profileKey, p_payload: { run_id: RUN_ID, illegal: true }, p_expected_version: null })
    };
    const blocked = (x) => !x.ok && x.status === 403 && /TENANT_MEMBERSHIP_REQUIRED/i.test(x.text);
    const gateIsolation = blocked(isolation.aReadB) && blocked(isolation.aWriteB) && blocked(isolation.bReadA) && blocked(isolation.bWriteA);
    assert(gateIsolation, `ISOLATION_GATE_FAILED ${JSON.stringify(isolation)}`);

    const entA = await raw(A.page, 'decision_pro_entitlements', 'GET', null, {
      tenant_id: `eq.${TENANT_A}`, select: 'tenant_id,entitlement_key,effective_value'
    });
    const entBCrossA = await raw(B.page, 'decision_pro_entitlements', 'GET', null, {
      tenant_id: `eq.${TENANT_A}`, select: 'tenant_id,entitlement_key,effective_value'
    });
    const rowsA = Array.isArray(entA.data) ? entA.data : [];
    const rowsBCross = Array.isArray(entBCrossA.data) ? entBCrossA.data : [];
    const gateEntitlement = entA.ok && rowsA.length === 8 && rowsA.every((r) => r.effective_value === true) && entBCrossA.ok && rowsBCross.length === 0;
    assert(gateEntitlement, `ENTITLEMENT_GATE_FAILED ${JSON.stringify({entA,entBCrossA})}`);

    const storageA = await storageAudit(A.page);
    const storageB = await storageAudit(B.page);
    const sessionRequests = [...A.sessionRequests, ...B.sessionRequests];
    const gateNoBearer = sessionRequests.length > 0 && sessionRequests.every((r) => !r.authorization) && storageA.jwt_like.length === 0 && storageA.bearer_like.length === 0 && storageB.jwt_like.length === 0 && storageB.bearer_like.length === 0;
    assert(gateNoBearer, `BEARER_EXPOSURE_GATE_FAILED ${JSON.stringify({sessionRequests,storageA,storageB})}`);

    await A.page.getByRole('button', { name: 'Sair' }).click();
    await B.page.getByRole('button', { name: 'Sair' }).click();

    console.log(JSON.stringify({
      status: 'PRC_WAVE1_SESSION_PROXY_TENANT_WRITE_E2E_PASS',
      run_id: RUN_ID,
      base: BASE,
      sessions: 2,
      gates: {
        cockpit_optimistic_version_conflict_readback: true,
        passport_outcome_lifecycle_append_only_path: true,
        tenant_isolation_A_B: true,
        decision_pro_entitlement: true,
        no_bearer_in_a2_session_requests_or_browser_storage: true
      },
      diagnostics: {
        version: { v1, v2, stale_status: stale.status, readback_version: Number(rr?.version || 0), readback_step: rr?.payload?.step ?? null },
        append: { passport: passport.status, outcome: outcome.status, lifecycle: lifecycle.status, mutation_attempt_status: mutationAttempt.status },
        isolation: { a_read_b: isolation.aReadB.status, a_write_b: isolation.aWriteB.status, b_read_a: isolation.bReadA.status, b_write_a: isolation.bWriteA.status },
        entitlement: { tenant_a_rows: rowsA.length, tenant_b_cross_a_rows: rowsBCross.length },
        session_proxy_requests_observed: sessionRequests.length,
        storage_a_items: storageA.item_count,
        storage_b_items: storageB.item_count
      },
      dis19: 'NOT_STARTED',
      dis20: 'NOT_STARTED',
      a3: 'NOT_STARTED'
    }));
  } finally {
    await A?.context?.close().catch(() => {});
    await B?.context?.close().catch(() => {});
    await browser.close();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({
    status: 'PRC_WAVE1_SESSION_PROXY_TENANT_WRITE_E2E_FAIL',
    reason: String(error?.message || error),
    dis19: 'NOT_STARTED', dis20: 'NOT_STARTED', a3: 'NOT_STARTED'
  }));
  process.exit(1);
});
