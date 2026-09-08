import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE = (process.env.AIO_E2E_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const TENANT_A = '82b1109c-cfac-407b-a722-b80c1255732e';
const TENANT_B = '190b78ac-28ee-45b1-ad9c-35b6dd90af59';
const RUN_ID = `DIS19-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

const CONTRACT = Object.freeze({
  api_version: 'v1',
  contract_version: 'DIS-19-v1',
  version_policy: 'DIS19-VERSION-POLICY-v1',
  frozen_at: '2026-09-06',
  endpoint_count: 11
});

const SLO = Object.freeze({
  availability_pct_min: 99.5,
  error_rate_pct_max: 1.0,
  p95_ms_max: 1500,
  sample_floor_for_gate: 10,
  contract: 'PRC-W1-OPS-SLO-v1'
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function percentile(values, p) {
  if (!values.length) return null;
  const xs = [...values].sort((a, b) => a - b);
  const idx = Math.min(xs.length - 1, Math.max(0, Math.ceil((p / 100) * xs.length) - 1));
  return xs[idx];
}

async function openIdentity(browser, slot) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });

  const email = `aio-dis19-${slot.toLowerCase()}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}@example.test`;
  const password = `D19!${crypto.randomBytes(18).toString('base64url')}a1`;

  const auth = await page.evaluate(async ({ email, password, slot }) => {
    const signup = await fetch('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: `AIO DIS19 ${slot}`, email, password })
    });
    const signupText = await signup.text();
    if (!signup.ok) return { ok: false, step: 'signup', status: signup.status, text: signupText.slice(0, 240) };

    const tokenRes = await fetch('/api/auth/token', { headers: { accept: 'application/json' } });
    const tokenText = await tokenRes.text();
    let token = null;
    try { token = JSON.parse(tokenText)?.token || null; } catch {}
    if (!token) {
      const session = await fetch('/api/auth/get-session', { headers: { accept: 'application/json' } });
      token = session.headers.get('set-auth-jwt');
    }
    if (!token) return { ok: false, step: 'token', status: tokenRes.status, text: tokenText.slice(0, 240) };

    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return { ok: true, token, subject: payload.sub || null, role: payload.role || null };
  }, { email, password, slot });

  assert(auth.ok, `AUTH_${slot}_FAILED ${JSON.stringify(auth)}`);
  assert(auth.subject, `AUTH_${slot}_SUBJECT_MISSING`);

  const bound = await page.evaluate(async ({ token, slot }) => {
    const r = await fetch('/api/a2/preview_test_bind_tenant', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_slot: slot }),
      cache: 'no-store'
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { ok: r.ok, status: r.status, data };
  }, { token: auth.token, slot });
  assert(bound.ok, `TENANT_BIND_${slot}_FAILED ${JSON.stringify(bound)}`);

  return { context, page, auth, bound, tenantId: slot === 'A' ? TENANT_A : TENANT_B };
}

async function api(page, token, method, path, payload) {
  return page.evaluate(async ({ token, method, path, payload }) => {
    const started = performance.now();
    const r = await fetch(path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
        ...(payload == null ? {} : { 'content-type': 'application/json' })
      },
      body: payload == null ? undefined : JSON.stringify(payload),
      cache: 'no-store'
    });
    const latency_ms = Number((performance.now() - started).toFixed(2));
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return {
      ok: r.ok,
      status: r.status,
      latency_ms,
      data,
      headers: {
        api_version: r.headers.get('x-aio-api-version'),
        contract_version: r.headers.get('x-aio-contract-version'),
        version_policy: r.headers.get('x-aio-version-policy'),
        rate_limit_state: r.headers.get('x-aio-rate-limit-state'),
        rate_limit_bounded: r.headers.get('x-aio-rate-limit-bounded'),
        rate_limit_policy_approved: r.headers.get('x-aio-rate-limit-policy-approved'),
        rate_limit_limit: r.headers.get('x-ratelimit-limit'),
        rate_limit_remaining: r.headers.get('x-ratelimit-remaining')
      }
    };
  }, { token, method, path, payload });
}

function assertContract(result, name) {
  assert(result.ok, `${name}_HTTP_${result.status} ${JSON.stringify(result.data)}`);
  assert(result.headers.api_version === CONTRACT.api_version, `${name}_API_VERSION ${JSON.stringify(result.headers)}`);
  assert(result.headers.contract_version === CONTRACT.contract_version, `${name}_CONTRACT_VERSION ${JSON.stringify(result.headers)}`);
  assert(result.headers.version_policy === CONTRACT.version_policy, `${name}_VERSION_POLICY ${JSON.stringify(result.headers)}`);
  assert(result.data?.api_version === CONTRACT.api_version, `${name}_BODY_API_VERSION`);
  assert(result.data?.contract_version === CONTRACT.contract_version, `${name}_BODY_CONTRACT_VERSION`);
  assert(result.data?.contract_frozen_at === CONTRACT.frozen_at, `${name}_FROZEN_AT`);
  assert(result.data?.version_policy?.no_silent_contract_rewrite === true, `${name}_VERSION_POLICY_REWRITE_GUARD`);
}

async function proveIsolation(A, B) {
  const profileKey = `dis19-rls-${RUN_ID}`;
  const call = (identity, resource, payload) => identity.page.evaluate(async ({ token, resource, payload }) => {
    const r = await fetch(`/api/a2/${resource}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store'
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { ok: r.ok, status: r.status, data };
  }, { token: identity.auth.token, resource, payload });

  const ownA = await call(A, 'cockpit_profile_put', { p_tenant_id: TENANT_A, p_profile_key: profileKey, p_payload: { run_id: RUN_ID }, p_expected_version: null });
  assert(ownA.ok, `RLS_OWN_WRITE_A_FAILED ${JSON.stringify(ownA)}`);

  const aReadB = await call(A, 'cockpit_profile_get', { p_tenant_id: TENANT_B, p_profile_key: profileKey });
  const bReadA = await call(B, 'cockpit_profile_get', { p_tenant_id: TENANT_A, p_profile_key: profileKey });
  const aWriteB = await call(A, 'cockpit_profile_put', { p_tenant_id: TENANT_B, p_profile_key: profileKey, p_payload: { illegal: true }, p_expected_version: null });
  const bWriteA = await call(B, 'cockpit_profile_put', { p_tenant_id: TENANT_A, p_profile_key: profileKey, p_payload: { illegal: true }, p_expected_version: null });

  const emptyOrDenied = (x) => (!x.ok && [401, 403, 409].includes(x.status)) || (x.ok && Array.isArray(x.data) && x.data.length === 0);
  const deniedWrite = (x) => !x.ok && [401, 403, 409].includes(x.status);
  assert(emptyOrDenied(aReadB), `RLS_A_READ_B_NOT_BLOCKED ${JSON.stringify(aReadB)}`);
  assert(emptyOrDenied(bReadA), `RLS_B_READ_A_NOT_BLOCKED ${JSON.stringify(bReadA)}`);
  assert(deniedWrite(aWriteB), `RLS_A_WRITE_B_NOT_BLOCKED ${JSON.stringify(aWriteB)}`);
  assert(deniedWrite(bWriteA), `RLS_B_WRITE_A_NOT_BLOCKED ${JSON.stringify(bWriteA)}`);

  return { ownA: ownA.status, aReadB: aReadB.status, bReadA: bReadA.status, aWriteB: aWriteB.status, bWriteA: bWriteA.status };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  let A, B;
  try {
    A = await openIdentity(browser, 'A');
    B = await openIdentity(browser, 'B');
    assert(A.auth.subject !== B.auth.subject, 'DISTINCT_AUTH_SUBJECTS_REQUIRED');

    const unauth = await A.page.evaluate(async () => {
      const r = await fetch('/v1/decision/readiness?firm_id=PF-0060&program_id=PROG-FYFX-2STEPPRO-20260901', { cache: 'no-store' });
      let data = null; try { data = await r.json(); } catch {}
      return { status: r.status, data };
    });
    assert(unauth.status === 401 && unauth.data?.status === 'AUTH_REQUIRED', `AUTH_FAIL_CLOSED_FAILED ${JSON.stringify(unauth)}`);

    const rls = await proveIsolation(A, B);

    const tests = [
      ['decision_readiness', 'GET', '/v1/decision/readiness?firm_id=PF-0060&program_id=PROG-FYFX-2STEPPRO-20260901', null],
      ['rule_dna', 'GET', '/v1/rule-dna?firm_id=PF-0007&program_id=PROG-ATLAS-ACCESS-1STEP-20260902', null],
      ['compatibility', 'POST', '/v1/compatibility', { firm_id: 'PF-0007', program_id: 'PROG-ATLAS-ACCESS-1STEP-20260902', trader_profile: { strategy: 'intraday' } }],
      ['scenario', 'POST', '/v1/scenario', { trader_profile: { market: 'ALL', strategy: 'intraday' }, preferences: { readiness_policy: 'STRICT', priority: 'BALANCED' } }],
      ['portfolio', 'POST', '/v1/portfolio', { selected_firm_ids: ['PF-0007', 'PF-0009'] }],
      ['explain_ranking', 'GET', '/v1/explain-ranking?firm_id=PF-0078', null],
      ['changes', 'GET', '/v1/changes?firm_id=PF-0078&since=2026-09-01', null],
      ['passport', 'POST', '/v1/passport', { firm_id: 'PF-0060', program_id: 'PROG-FYFX-2STEPPRO-20260901', profile: { strategy: 'intraday', program_id: 'PROG-FYFX-2STEPPRO-20260901', run_id: RUN_ID } }],
      ['digital_twin', 'GET', '/v1/digital-twin?firm_id=PF-0007', null],
      ['unknowns', 'GET', '/v1/unknowns?firm_id=PF-0007', null],
      ['research_queue', 'GET', '/v1/research-queue?scope=ALL', null]
    ];

    assert(tests.length === CONTRACT.endpoint_count, 'FROZEN_ENDPOINT_COUNT_CHANGED');
    const results = {};
    for (const [name, method, path, payload] of tests) {
      const result = await api(A.page, A.auth.token, method, path, payload);
      assertContract(result, name.toUpperCase());
      results[name] = result;
    }

    const readiness = results.decision_readiness.data;
    assert(readiness.gate_basis?.strict?.distance_to_strict === 0, `STRICT_D0_NOT_PRESERVED ${JSON.stringify(readiness)}`);
    assert(readiness.gate_basis?.strict?.current_evidence_gate === 'PASS', `CURRENT_EVIDENCE_NOT_PASS ${JSON.stringify(readiness)}`);
    assert(readiness.freshness?.availability_s0_hours === 24, 'AVAILABILITY_S0_CONTRACT_CHANGED');
    assert(readiness.provenance?.sources?.length >= 2, 'READINESS_PROVENANCE_MISSING');

    const dna = results.rule_dna.data;
    assert(dna.provenance?.sheet === 'Rule DNA', 'RULE_DNA_PROVENANCE_MISSING');
    assert(typeof dna.dna_hash === 'string' && dna.dna_hash.length === 64, 'RULE_DNA_HASH_INVALID');

    const compatibility = results.compatibility.data;
    assert(compatibility.evidence?.no_inference_from_absence === true, 'COMPATIBILITY_ABSENCE_INFERENCE_GUARD_MISSING');
    assert(compatibility.evidence?.provenance?.sheet === 'Rule Compatibility', 'COMPATIBILITY_PROVENANCE_MISSING');

    const scenario = results.scenario.data;
    assert(scenario.readiness?.hard_gate_preserved === true, 'SCENARIO_READINESS_HARD_GATE_MISSING');
    assert(scenario.readiness?.baseline_rank_order_preserved === true, 'SCENARIO_BASELINE_ORDER_NOT_PRESERVED');
    assert(scenario.readiness?.no_silent_reranking === true, 'SCENARIO_SILENT_RERANK_GUARD_MISSING');
    assert(Array.isArray(scenario.candidate_results) && scenario.candidate_results.every((x) => x.provenance), 'SCENARIO_CANDIDATE_PROVENANCE_MISSING');

    const portfolio = results.portfolio.data;
    assert(portfolio.no_risk_reduction_guarantee === true, 'PORTFOLIO_RISK_GUARD_MISSING');
    assert(portfolio.winner_rule === 'NO_SINGLE_WINNER_IF_ANY_NOT_READY', 'PORTFOLIO_WINNER_RULE_CHANGED');

    const ranking = results.explain_ranking.data;
    assert(ranking.explanation?.no_silent_reranking === true && ranking.explanation?.baseline_rank_preserved === true, 'RANKING_REORDER_GUARD_MISSING');
    assert(ranking.provenance?.sheet === 'Materialized_Rankings', 'RANKING_PROVENANCE_MISSING');

    const changes = results.changes.data;
    assert(changes.provenance?.traceable_only === true, 'CHANGES_TRACEABILITY_GUARD_MISSING');

    const passport = results.passport.data;
    assert(passport.persistence === 'REMOTE_APPEND_ONLY', `PASSPORT_NOT_REMOTE_APPEND_ONLY ${JSON.stringify(passport)}`);
    assert(passport.tenant_id === TENANT_A, `PASSPORT_TENANT_BINDING_MISMATCH ${JSON.stringify(passport)}`);
    assert(passport.subject_id === A.auth.subject, `PASSPORT_SUBJECT_BINDING_MISMATCH ${JSON.stringify(passport)}`);
    assert(passport.timestamped_decision_snapshot?.decision_readiness?.provenance?.sources?.length >= 2, 'PASSPORT_PROVENANCE_MISSING');

    const mutation = await A.page.evaluate(async ({ token }) => {
      const r = await fetch('/api/a2/passport_append', { method: 'PATCH', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}' });
      return { status: r.status };
    }, { token: A.auth.token });
    assert(mutation.status >= 400, `PASSPORT_MUTATION_NOT_BLOCKED ${JSON.stringify(mutation)}`);

    const twin = results.digital_twin.data;
    assert(twin.version?.unknown_explicit === true, 'DIGITAL_TWIN_UNKNOWN_EXPLICIT_GUARD_MISSING');
    assert(twin.provenance?.sheet === 'Digital Twin', 'DIGITAL_TWIN_PROVENANCE_MISSING');

    const unknowns = results.unknowns.data;
    assert(unknowns.epistemic_rule === 'UNKNOWN_IS_NOT_NEGATIVE' && unknowns.unknown_is_negative === false, 'UNKNOWN_NEGATIVE_GUARD_BROKEN');
    assert(unknowns.provenance?.sheets?.includes('Risk & Unknowns'), 'UNKNOWNS_PROVENANCE_MISSING');

    const queue = results.research_queue.data;
    assert(queue.stop_rules_preserved === true && queue.saturation_preserved === true, 'RESEARCH_QUEUE_STOP_RULES_BROKEN');
    assert(queue.provenance?.sheet === 'Research Autopilot', 'RESEARCH_QUEUE_PROVENANCE_MISSING');

    const functional = Object.values(results);
    const rateStates = functional.map((r) => r.headers.rate_limit_bounded);
    const rateLimitBounded = rateStates.every((x) => x === 'true');
    const rateLimitPolicyApproved = functional.every((r) => r.headers.rate_limit_policy_approved === 'true');

    const readOnlySamples = [
      '/v1/decision/readiness?firm_id=PF-0060&program_id=PROG-FYFX-2STEPPRO-20260901',
      '/v1/rule-dna?firm_id=PF-0007&program_id=PROG-ATLAS-ACCESS-1STEP-20260902',
      '/v1/explain-ranking?firm_id=PF-0078',
      '/v1/changes?firm_id=PF-0078&since=2026-09-01',
      '/v1/digital-twin?firm_id=PF-0007',
      '/v1/unknowns?firm_id=PF-0007',
      '/v1/research-queue?scope=ALL'
    ];
    const sloRows = [];
    for (let i = 0; i < SLO.sample_floor_for_gate; i++) {
      const path = readOnlySamples[i % readOnlySamples.length];
      sloRows.push(await api(A.page, A.auth.token, 'GET', path, null));
    }
    const allMeasured = [...functional, ...sloRows];
    const successes = allMeasured.filter((x) => x.ok).length;
    const availability = (successes / allMeasured.length) * 100;
    const errorRate = 100 - availability;
    const latencies = allMeasured.map((x) => x.latency_ms).filter(Number.isFinite);
    const p95 = percentile(latencies, 95);
    const sloPass = availability >= SLO.availability_pct_min && errorRate <= SLO.error_rate_pct_max && p95 <= SLO.p95_ms_max && sloRows.every((x) => x.ok);

    const output = {
      status: rateLimitBounded && rateLimitPolicyApproved && sloPass ? 'DIS19_EXTERNAL_DECISION_API_E2E_PASS' : 'DIS19_EXTERNAL_DECISION_API_EXIT_GATE_HOLD',
      run_id: RUN_ID,
      base_url: BASE,
      frozen_contract: CONTRACT,
      auth: { real_sessions: 2, distinct_subjects: true, unauth_fail_closed: true },
      tenant_isolation_rls: { pass: true, diagnostics: rls },
      endpoint_gate: { pass: true, count: functional.length, expected: CONTRACT.endpoint_count },
      provenance_gate: true,
      version_policy_gate: true,
      availability_s0_and_strict_gate: true,
      unknown_not_negative_gate: true,
      no_silent_reranking_gate: true,
      passport_append_only_gate: true,
      rate_limit_gate: {
        pass: rateLimitBounded && rateLimitPolicyApproved,
        bounded: rateLimitBounded,
        policy_approved: rateLimitPolicyApproved,
        observed_states: [...new Set(functional.map((r) => r.headers.rate_limit_state))],
        observed_limits: [...new Set(functional.map((r) => r.headers.rate_limit_limit).filter(Boolean))]
      },
      slo_gate: {
        pass: sloPass,
        slo: SLO,
        measured_requests: allMeasured.length,
        availability_pct: Number(availability.toFixed(3)),
        error_rate_pct: Number(errorRate.toFixed(3)),
        p50_ms: percentile(latencies, 50),
        p95_ms: p95,
        max_ms: latencies.length ? Math.max(...latencies) : null
      },
      endpoints: Object.fromEntries(Object.entries(results).map(([name, r]) => [name, { status: r.status, latency_ms: r.latency_ms, rate_limit_bounded: r.headers.rate_limit_bounded }])),
      dis20: 'UNCHANGED',
      a3: 'NOT_STARTED',
      control_plane_promoted: false
    };

    console.log(JSON.stringify(output));
    if (output.status !== 'DIS19_EXTERNAL_DECISION_API_E2E_PASS') process.exitCode = 2;
  } finally {
    await A?.context?.close().catch(() => {});
    await B?.context?.close().catch(() => {});
    await browser.close();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({
    status: 'DIS19_EXTERNAL_DECISION_API_E2E_FAIL',
    reason: String(error?.message || error),
    run_id: RUN_ID,
    dis20: 'UNCHANGED',
    a3: 'NOT_STARTED',
    control_plane_promoted: false
  }));
  process.exit(1);
});