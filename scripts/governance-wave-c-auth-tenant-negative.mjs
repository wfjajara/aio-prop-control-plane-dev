import crypto from 'node:crypto';

const BASE = process.env.AIO_E2E_BASE_URL || 'http://localhost:3000';
const AUTH_BASE = process.env.NEON_AUTH_BASE_URL;
const DATA_API = process.env.NEON_DATA_API_URL;
const TENANT_A = '82b1109c-cfac-407b-a722-b80c1255732e';
const TENANT_B = '190b78ac-28ee-45b1-ad9c-35b6dd90af59';

function assert(value, message) {
  if (!value) throw new Error(message);
}

function setCookies(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const one = headers.get('set-cookie');
  return one ? [one] : [];
}

function cookieHeader(cookies) {
  return cookies.map((c) => c.split(';', 1)[0]).join('; ');
}

function cookieMap(cookies) {
  const out = new Map();
  for (const c of cookies) {
    const pair = c.split(';', 1)[0];
    const i = pair.indexOf('=');
    if (i > 0) out.set(pair.slice(0, i), pair.slice(i + 1));
  }
  return out;
}

async function bodyOf(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return text; }
}

async function rpc(jwt, name, payload) {
  const res = await fetch(`${DATA_API}/rpc/${name}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${jwt}`,
      accept: 'application/json',
      'accept-profile': 'api_a2',
      'content-profile': 'api_a2',
      'content-type': 'application/json',
      prefer: 'return=representation'
    },
    body: JSON.stringify(payload || {}),
    cache: 'no-store'
  });
  return { res, body: await bodyOf(res) };
}

async function main() {
  assert(AUTH_BASE && DATA_API, 'ISOLATED_NEON_TARGETS_REQUIRED');
  const email = `wave-c-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password = `WaveC!${crypto.randomBytes(18).toString('base64url')}a1`;

  const crossOrigin = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://cross-origin.invalid' },
    body: JSON.stringify({ email, password }),
    cache: 'no-store'
  });
  const crossOriginBody = await bodyOf(crossOrigin);
  assert(crossOrigin.status === 403, `CSRF_ORIGIN_NOT_BLOCKED ${crossOrigin.status} ${JSON.stringify(crossOriginBody)}`);
  assert(crossOriginBody?.fail_closed === true, 'CSRF_ORIGIN_NOT_FAIL_CLOSED');

  const signup = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE },
    body: JSON.stringify({ name: 'Wave C Isolation', email, password }),
    cache: 'no-store'
  });
  const signupBody = await bodyOf(signup);
  assert(signup.ok, `SIGNUP_FAILED ${signup.status} ${JSON.stringify(signupBody)}`);
  const cookies1 = setCookies(signup.headers);
  const cookie1 = cookieHeader(cookies1);
  assert(cookie1, 'SIGNUP_SESSION_COOKIE_MISSING');

  const initialContext = await fetch(`${BASE}/api/a2-session/session_context`, {
    method: 'POST', headers: { cookie: cookie1 }, cache: 'no-store'
  });
  const initialBody = await bodyOf(initialContext);
  assert(initialContext.status === 403 && initialBody?.authenticated === true, `INITIAL_CONTEXT_NOT_FAIL_CLOSED ${initialContext.status} ${JSON.stringify(initialBody)}`);
  assert(Array.isArray(initialBody?.memberships) && initialBody.memberships.length === 0, 'UNEXPECTED_INITIAL_MEMBERSHIP');

  const upstreamSession = await fetch(`${AUTH_BASE}/get-session`, {
    method: 'GET', headers: { cookie: cookie1, accept: 'application/json' }, cache: 'no-store'
  });
  const jwt = upstreamSession.headers.get('set-auth-jwt') || '';
  assert(upstreamSession.ok && jwt, `ISOLATED_JWT_MISSING ${upstreamSession.status}`);

  const bind = await rpc(jwt, 'preview_test_bind_tenant', { p_slot: 'A' });
  assert(bind.res.ok, `TEST_BIND_FAILED ${bind.res.status} ${JSON.stringify(bind.body)}`);
  const boundRow = Array.isArray(bind.body) ? bind.body[0] : bind.body;
  assert(String(boundRow?.tenant_id) === TENANT_A, `WRONG_TEST_TENANT ${JSON.stringify(bind.body)}`);

  const ownPut = await rpc(jwt, 'cockpit_profile_put', {
    p_tenant_id: TENANT_A,
    p_profile_key: 'wave-c-negative',
    p_payload: { source: 'wave-c', owner: 'A' },
    p_expected_version: null
  });
  assert(ownPut.res.ok, `OWN_TENANT_WRITE_FAILED ${ownPut.res.status} ${JSON.stringify(ownPut.body)}`);

  const ownGet = await rpc(jwt, 'cockpit_profile_get', {
    p_tenant_id: TENANT_A,
    p_profile_key: 'wave-c-negative'
  });
  assert(ownGet.res.ok && Array.isArray(ownGet.body) && ownGet.body.length === 1, `OWN_TENANT_READ_FAILED ${ownGet.res.status} ${JSON.stringify(ownGet.body)}`);

  const crossGet = await rpc(jwt, 'cockpit_profile_get', {
    p_tenant_id: TENANT_B,
    p_profile_key: 'wave-c-negative'
  });
  assert(crossGet.res.ok && Array.isArray(crossGet.body) && crossGet.body.length === 0, `CROSS_TENANT_READ_LEAK ${crossGet.res.status} ${JSON.stringify(crossGet.body)}`);

  const crossPut = await rpc(jwt, 'cockpit_profile_put', {
    p_tenant_id: TENANT_B,
    p_profile_key: 'wave-c-negative',
    p_payload: { source: 'wave-c', owner: 'ILLEGAL' },
    p_expected_version: null
  });
  assert(!crossPut.res.ok, `CROSS_TENANT_WRITE_ALLOWED ${crossPut.res.status} ${JSON.stringify(crossPut.body)}`);

  const appCross = await fetch(`${BASE}/api/a2-session/cockpit_profile_put`, {
    method: 'POST',
    headers: { cookie: cookie1, 'content-type': 'application/json' },
    body: JSON.stringify({
      p_tenant_id: TENANT_B,
      p_profile_key: 'wave-c-negative',
      p_payload: { source: 'wave-c', owner: 'ILLEGAL_APP' },
      p_expected_version: null
    }),
    cache: 'no-store'
  });
  const appCrossBody = await bodyOf(appCross);
  assert(appCross.status === 403 && appCrossBody?.status === 'TENANT_MEMBERSHIP_REQUIRED', `APP_CROSS_TENANT_NOT_BLOCKED ${appCross.status} ${JSON.stringify(appCrossBody)}`);

  const signout1 = await fetch(`${BASE}/api/auth/sign-out`, {
    method: 'POST',
    headers: { cookie: cookie1, 'content-type': 'application/json', origin: BASE },
    body: '{}', cache: 'no-store'
  });
  assert(signout1.ok, `SIGNOUT_1_FAILED ${signout1.status}`);

  const revoked = await fetch(`${BASE}/api/a2-session/session_context`, {
    method: 'POST', headers: { cookie: cookie1 }, cache: 'no-store'
  });
  const revokedBody = await bodyOf(revoked);
  assert(revoked.status === 401 && revokedBody?.authenticated !== true, `OLD_SESSION_NOT_REVOKED ${revoked.status} ${JSON.stringify(revokedBody)}`);

  const signin = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE },
    body: JSON.stringify({ email, password }), cache: 'no-store'
  });
  const signinBody = await bodyOf(signin);
  assert(signin.ok, `SIGNIN_FAILED ${signin.status} ${JSON.stringify(signinBody)}`);
  const cookies2 = setCookies(signin.headers);
  const cookie2 = cookieHeader(cookies2);
  assert(cookie2, 'REAUTH_SESSION_COOKIE_MISSING');

  const map1 = cookieMap(cookies1);
  const map2 = cookieMap(cookies2);
  const commonSessionNames = [...map1.keys()].filter((n) => map2.has(n) && /session|auth|token/i.test(n));
  const rotated = commonSessionNames.some((n) => map1.get(n) !== map2.get(n));
  assert(rotated || cookie1 !== cookie2, 'SESSION_NOT_ROTATED_AFTER_REAUTH');

  const reauth = await fetch(`${BASE}/api/a2-session/session_context`, {
    method: 'POST', headers: { cookie: cookie2 }, cache: 'no-store'
  });
  const reauthBody = await bodyOf(reauth);
  assert(reauth.ok && reauthBody?.authenticated === true, `REAUTH_CONTEXT_FAILED ${reauth.status} ${JSON.stringify(reauthBody)}`);

  await fetch(`${BASE}/api/auth/sign-out`, {
    method: 'POST',
    headers: { cookie: cookie2, 'content-type': 'application/json', origin: BASE },
    body: '{}', cache: 'no-store'
  });

  console.log(JSON.stringify({
    status: 'GOVERNANCE_WAVE_C_AUTH_TENANT_NEGATIVE_PASS',
    csrf_cross_origin: 'PASS_FAIL_CLOSED',
    session_revocation: 'PASS',
    session_rotation: 'PASS',
    tenant_direct_read_own: 'PASS',
    tenant_direct_read_cross: 'PASS_ZERO_ROWS',
    tenant_direct_write_cross: 'PASS_DENIED',
    tenant_app_write_cross: 'PASS_403',
    isolated_auth: AUTH_BASE,
    isolated_data_api: DATA_API
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({ status: 'GOVERNANCE_WAVE_C_AUTH_TENANT_NEGATIVE_FAIL', reason: String(error?.message || error) }));
  process.exit(1);
});
