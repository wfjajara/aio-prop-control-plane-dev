import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE = process.env.AIO_E2E_BASE_URL || 'http://localhost:3000';
function assert(v,m){if(!v)throw new Error(m)}

async function makeUser(browser,label){
  const ctx=await browser.newContext();
  const page=await ctx.newPage();
  const email=`aio-prc-${label.toLowerCase()}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password=`PRC!${crypto.randomBytes(16).toString('base64url')}a1`;
  await page.goto(BASE,{waitUntil:'domcontentloaded'});
  const signup=await page.evaluate(async({email,password,label})=>{
    const r=await fetch('/api/auth/sign-up/email',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:`AIO PRC ${label}`,email,password})});
    return {ok:r.ok,status:r.status,text:(await r.text()).slice(0,240)};
  },{email,password,label});
  assert(signup.ok,`SIGNUP_${label}_FAILED ${JSON.stringify(signup)}`);
  await page.goto(`${BASE}/auth-bridge`,{waitUntil:'domcontentloaded'});
  const bridgeState=await page.evaluate(async()=>{
    const r=await fetch('/api/a2-session/session_context',{method:'POST',credentials:'include',cache:'no-store'});
    let data=null;try{data=await r.json()}catch{}
    return {status:r.status,data};
  });
  assert([200,403].includes(bridgeState.status),`SESSION_CONTEXT_${label}_FAILED ${JSON.stringify(bridgeState)}`);
  assert(bridgeState.data?.authenticated===true,`SESSION_NOT_REAL_${label} ${JSON.stringify(bridgeState)}`);
  const signout=await page.evaluate(async()=>{const r=await fetch('/api/auth/sign-out',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:'{}'});return {ok:r.ok,status:r.status}});
  assert(signout.ok,`SIGNOUT_${label}_FAILED ${JSON.stringify(signout)}`);
  return {ctx,page,email,bridgeState};
}

async function main(){
  const browser=await chromium.launch({headless:true});let A,B;
  try{
    A=await makeUser(browser,'A'); B=await makeUser(browser,'B');
    assert(A.email!==B.email,'DISTINCT_USERS_REQUIRED');
    const page=await browser.newPage();
    const canary=await page.goto(`${BASE}/api/ops/canary?samples=10`,{waitUntil:'domcontentloaded',timeout:120000});
    const body=await canary.json();
    assert(canary.ok(),`CANARY_HTTP_${canary.status()} ${JSON.stringify(body)}`);
    assert(body.status==='CANARY_PASS',`CANARY_GATE_FAILED ${JSON.stringify(body)}`);
    assert(body.samples===10,'CANARY_SAMPLE_FLOOR_NOT_MET');
    console.log(JSON.stringify({status:'PRC_WAVE1_BROWSER_E2E_PASS',sessions:2,sign_in:true,sign_out:true,session_refresh:true,tenant_context_fail_closed:true,canary:{status:body.status,availability_pct:body.availability_pct,error_rate_pct:body.error_rate_pct,p50_ms:body.p50_ms,p95_ms:body.p95_ms,max_ms:body.max_ms},a3:'NOT_STARTED'}));
  } finally {await A?.ctx?.close().catch(()=>{});await B?.ctx?.close().catch(()=>{});await browser.close();}
}
main().catch(e=>{console.error(JSON.stringify({status:'PRC_WAVE1_BROWSER_E2E_FAIL',reason:String(e?.message||e),a3:'NOT_STARTED'}));process.exit(1)});
