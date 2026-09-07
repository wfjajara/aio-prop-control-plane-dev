import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE = process.env.AIO_E2E_BASE_URL || 'http://localhost:3000';

async function identity(browser, slot) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const email = `aio-wave2-diag-${slot.toLowerCase()}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password = `W2!${crypto.randomBytes(18).toString('base64url')}a1`;
  const out = await page.evaluate(async ({ email, password, slot }) => {
    const signup = await fetch('/api/auth/sign-up/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: `Wave2 Diag ${slot}`, email, password }) });
    const signupText = await signup.text();
    if (!signup.ok) return { ok:false, signup_status:signup.status, signup_text:signupText.slice(0,160) };
    const tr = await fetch('/api/auth/token', { headers:{ accept:'application/json' } });
    const tt = await tr.text();
    let token = null;
    try { token = JSON.parse(tt)?.token || null; } catch {}
    if (!token) {
      const sr = await fetch('/api/auth/get-session', { headers:{ accept:'application/json' } });
      token = sr.headers.get('set-auth-jwt');
    }
    if (!token) return { ok:false, token_status:tr.status, token_text:tt.slice(0,160) };
    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
    window.__diagToken = token;
    return { ok:true, claims:{ sub:p.sub||null, role:p.role||null, iss:p.iss||null, aud:p.aud||null, iat:p.iat||null, exp:p.exp||null } };
  }, { email, password, slot });
  return { context, page, out };
}

async function bind(page, slot) {
  return page.evaluate(async (slot) => {
    const attempts = [];
    for (let i=0;i<4;i++) {
      const r = await fetch('/api/a2/preview_test_bind_tenant', { method:'POST', headers:{ authorization:'Bearer '+window.__diagToken, 'content-type':'application/json', prefer:'return=representation' }, body:JSON.stringify({p_slot:slot}) });
      const text = await r.text();
      attempts.push({ status:r.status, text:text.slice(0,220) });
      if (r.ok) break;
      await new Promise(resolve => setTimeout(resolve, 750));
    }
    return attempts;
  }, slot);
}

const browser = await chromium.launch({ headless:true });
let A,B;
try {
  A = await identity(browser,'A');
  B = await identity(browser,'B');
  const aBind = A.out.ok ? await bind(A.page,'A') : [];
  const bBind = B.out.ok ? await bind(B.page,'B') : [];
  console.log(JSON.stringify({ status:'WAVE2_AUTH_DIAG', A:A.out, B:B.out, a_bind:aBind, b_bind:bBind }));
} finally {
  await A?.context?.close().catch(()=>{});
  await B?.context?.close().catch(()=>{});
  await browser.close();
}
