import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE = process.env.AIO_E2E_BASE_URL || 'https://aio-prop-control-plane-dev.vercel.app';
const TENANT_A = '82b1109c-cfac-407b-a722-b80c1255732e';
const TENANT_B = '190b78ac-28ee-45b1-ad9c-35b6dd90af59';
const RUN_ID = `PRC-W1-SPTW-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
function assert(v,m){if(!v)throw new Error(m)}
function password(slot){return `P4G!${crypto.createHash('sha256').update(`aio-prc-wave1-fixture-${slot}`).digest('base64url').slice(0,26)}a1`}
function rec(v){return Array.isArray(v)?v[0]:v}
async function openFixture(browser,slot,tenant){
  const context=await browser.newContext(); const page=await context.newPage(); const requests=[];
  page.on('request',r=>{if(r.url().includes('/api/a2-session/')){const h=r.headers();requests.push({method:r.method(),path:new URL(r.url()).pathname,authorization:h.authorization||null})}});
  const email=`aio-prc-w1-fixture-${slot.toLowerCase()}-20260907@example.com`;
  await page.goto(`${BASE}/auth-bridge`,{waitUntil:'domcontentloaded',timeout:120000});
  await page.getByLabel('Email').fill(email); await page.getByLabel('Senha').fill(password(slot));
  const rp=page.waitForResponse(r=>r.url().includes('/api/auth/sign-in/email')&&r.request().method()==='POST',{timeout:30000});
  await page.getByRole('button',{name:'Entrar'}).click(); const login=await rp; const loginText=await login.text();
  assert(login.ok(),`LOGIN_${slot}_FAILED status=${login.status()} body=${loginText.slice(0,220)}`);
  const session=await page.evaluate(async()=>{const r=await fetch('/api/a2-session/session_context',{method:'POST',credentials:'include',cache:'no-store'});const t=await r.text();let d=t;try{d=JSON.parse(t)}catch{};return{ok:r.ok,status:r.status,data:d,text:t}});
  assert(session.ok&&session.data?.authenticated===true,`SESSION_${slot}_FAILED ${JSON.stringify(session)}`);
  const memberships=Array.isArray(session.data?.memberships)?session.data.memberships:[];
  assert(memberships.some(m=>String(m.tenant_id)===tenant),`TENANT_${slot}_NOT_BOUND ${JSON.stringify(memberships)}`);
  return{context,page,email,tenant,memberships,requests};
}
async function raw(page,resource,method,payload=null,query=null){return page.evaluate(async({resource,method,payload,query})=>{const qs=query?`?${new URLSearchParams(query).toString()}`:'';const r=await fetch(`/api/a2-session/${encodeURIComponent(resource)}${qs}`,{method,credentials:'include',cache:'no-store',headers:{'content-type':'application/json','prefer':'return=representation'},body:method==='POST'?JSON.stringify(payload||{}):undefined});const t=await r.text();let d=t;try{d=JSON.parse(t)}catch{};return{ok:r.ok,status:r.status,data:d,text:t}},{resource,method,payload,query})}
async function storageAudit(page){return page.evaluate(()=>{const rows=[];for(const store of[localStorage,sessionStorage])for(let i=0;i<store.length;i++){const key=store.key(i);rows.push({key,value:store.getItem(key)||''})}return{item_count:rows.length,jwt_like:rows.filter(x=>/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(x.value)).map(x=>x.key),bearer_like:rows.filter(x=>/Bearer\s+/i.test(x.value)).map(x=>x.key)}})}
async function main(){const browser=await chromium.launch({headless:true});let A,B;try{
  A=await openFixture(browser,'A',TENANT_A); B=await openFixture(browser,'B',TENANT_B);
  const key=`prc-w1-${RUN_ID}`;
  const p1=await raw(A.page,'cockpit_profile_put','POST',{p_tenant_id:TENANT_A,p_profile_key:key,p_payload:{run_id:RUN_ID,step:1},p_expected_version:null}); const v1=Number(rec(p1.data)?.version||0);
  const p2=await raw(A.page,'cockpit_profile_put','POST',{p_tenant_id:TENANT_A,p_profile_key:key,p_payload:{run_id:RUN_ID,step:2},p_expected_version:v1||null}); const v2=Number(rec(p2.data)?.version||0);
  const stale=await raw(A.page,'cockpit_profile_put','POST',{p_tenant_id:TENANT_A,p_profile_key:key,p_payload:{run_id:RUN_ID,step:999},p_expected_version:v1||1}); const rb=await raw(A.page,'cockpit_profile_get','POST',{p_tenant_id:TENANT_A,p_profile_key:key}); const rr=rec(rb.data);
  assert(p1.ok&&p2.ok&&rb.ok&&v1>=1&&v2>v1&&!stale.ok&&/VERSION_CONFLICT/i.test(stale.text)&&Number(rr?.version)===v2&&Number(rr?.payload?.step)===2,`VERSION_GATE_FAILED ${JSON.stringify({p1,p2,stale,rb,v1,v2})}`);
  const observedAt=new Date().toISOString();
  const passport=await raw(A.page,'passport_append','POST',{p_tenant_id:TENANT_A,p_firm_id:'PRC-W1-FIRM',p_program_id:'PRC-W1-PROGRAM',p_decision_state:'TEST_OBSERVED',p_payload:{run_id:RUN_ID},p_snapshot_version:RUN_ID,p_content_sha256:'9e2ddb1ff9412ce8dd0722c775f21feac55a1c5c0ec6acf2f925e6604ff91ff1'});
  const outcome=await raw(A.page,'outcome_append','POST',{p_tenant_id:TENANT_A,p_firm_id:'PRC-W1-FIRM',p_program_id:'PRC-W1-PROGRAM',p_observed_outcome:'TEST_OBSERVED',p_payload:{run_id:RUN_ID},p_observed_at:observedAt});
  const lifecycle=await raw(A.page,'lifecycle_append','POST',{p_tenant_id:TENANT_A,p_firm_id:'PRC-W1-FIRM',p_program_id:'PRC-W1-PROGRAM',p_lifecycle_stage:'PURCHASED',p_previous_stage:null,p_payload:{run_id:RUN_ID},p_observed_at:observedAt});
  const mutation=await A.page.evaluate(async()=>{const r=await fetch('/api/a2-session/outcome_append',{method:'PATCH',credentials:'include',headers:{'content-type':'application/json'},body:'{}'});return{status:r.status,text:(await r.text()).slice(0,200)}});
  assert(passport.ok&&outcome.ok&&lifecycle.ok&&mutation.status>=400,`APPEND_GATE_FAILED ${JSON.stringify({passport,outcome,lifecycle,mutation})}`);
  const isolation={aReadB:await raw(A.page,'cockpit_profile_get','POST',{p_tenant_id:TENANT_B,p_profile_key:key}),aWriteB:await raw(A.page,'cockpit_profile_put','POST',{p_tenant_id:TENANT_B,p_profile_key:key,p_payload:{run_id:RUN_ID,illegal:true},p_expected_version:null}),bReadA:await raw(B.page,'cockpit_profile_get','POST',{p_tenant_id:TENANT_A,p_profile_key:key}),bWriteA:await raw(B.page,'cockpit_profile_put','POST',{p_tenant_id:TENANT_A,p_profile_key:key,p_payload:{run_id:RUN_ID,illegal:true},p_expected_version:null})}; const blocked=x=>!x.ok&&x.status===403&&/TENANT_MEMBERSHIP_REQUIRED/i.test(x.text); assert(Object.values(isolation).every(blocked),`ISOLATION_GATE_FAILED ${JSON.stringify(isolation)}`);
  const entA=await raw(A.page,'decision_pro_entitlements','GET',null,{tenant_id:`eq.${TENANT_A}`,select:'tenant_id,entitlement_key,effective_value'}); const entBCrossA=await raw(B.page,'decision_pro_entitlements','GET',null,{tenant_id:`eq.${TENANT_A}`,select:'tenant_id,entitlement_key,effective_value'}); const rowsA=Array.isArray(entA.data)?entA.data:[]; const rowsB=Array.isArray(entBCrossA.data)?entBCrossA.data:[]; assert(entA.ok&&rowsA.length===8&&rowsA.every(r=>r.effective_value===true)&&entBCrossA.ok&&rowsB.length===0,`ENTITLEMENT_GATE_FAILED ${JSON.stringify({entA,entBCrossA})}`);
  const storageA=await storageAudit(A.page),storageB=await storageAudit(B.page),reqs=[...A.requests,...B.requests]; assert(reqs.length>0&&reqs.every(r=>!r.authorization)&&storageA.jwt_like.length===0&&storageA.bearer_like.length===0&&storageB.jwt_like.length===0&&storageB.bearer_like.length===0,`NO_BEARER_GATE_FAILED ${JSON.stringify({reqs,storageA,storageB})}`);
  await A.page.getByRole('button',{name:'Sair'}).click(); await B.page.getByRole('button',{name:'Sair'}).click();
  console.log(JSON.stringify({status:'PRC_WAVE1_SESSION_PROXY_TENANT_WRITE_E2E_PASS',run_id:RUN_ID,base:BASE,sessions:2,gates:{cockpit_optimistic_version_conflict_readback:true,passport_outcome_lifecycle_append_only_path:true,tenant_isolation_A_B:true,decision_pro_entitlement:true,no_bearer_in_a2_session_requests_or_browser_storage:true},diagnostics:{version:{v1,v2,stale_status:stale.status,readback_version:Number(rr?.version||0),readback_step:rr?.payload?.step??null},append:{passport:passport.status,outcome:outcome.status,lifecycle:lifecycle.status,mutation_attempt_status:mutation.status},isolation:{a_read_b:isolation.aReadB.status,a_write_b:isolation.aWriteB.status,b_read_a:isolation.bReadA.status,b_write_a:isolation.bWriteA.status},entitlement:{tenant_a_rows:rowsA.length,tenant_b_cross_a_rows:rowsB.length},session_proxy_requests_observed:reqs.length,storage_a_items:storageA.item_count,storage_b_items:storageB.item_count},dis19:'NOT_STARTED',dis20:'NOT_STARTED',a3:'NOT_STARTED'}));
}finally{await A?.context?.close().catch(()=>{});await B?.context?.close().catch(()=>{});await browser.close()}}
main().catch(e=>{console.error(JSON.stringify({status:'PRC_WAVE1_SESSION_PROXY_TENANT_WRITE_E2E_FAIL',reason:String(e?.message||e),dis19:'NOT_STARTED',dis20:'NOT_STARTED',a3:'NOT_STARTED'}));process.exit(1)});
