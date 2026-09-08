import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE='https://aio-prop-control-plane-dev.vercel.app';
function fixturePassword(slot){return `P4G!${crypto.createHash('sha256').update(`aio-prc-wave1-fixture-${slot}`).digest('base64url').slice(0,26)}a1`;}
function decodeJwt(token){const p=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(Buffer.from(p,'base64').toString('utf8'));}
async function run(slot){
  const browser=await chromium.launch({headless:true});
  const ctx=await browser.newContext();
  const page=await ctx.newPage();
  const email=`aio-prc-w1-fixture-${slot.toLowerCase()}-20260907@example.com`;
  const password=fixturePassword(slot);
  try{
    await page.goto(BASE,{waitUntil:'domcontentloaded',timeout:120000});
    const auth=await page.evaluate(async({email,password,slot})=>{
      async function req(path,body){const r=await fetch(path,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const t=await r.text();let d=t;try{d=JSON.parse(t)}catch{};return{ok:r.ok,status:r.status,data:d};}
      let r=await req('/api/auth/sign-in/email',{email,password});
      let mode='sign-in';
      if(!r.ok){r=await req('/api/auth/sign-up/email',{name:`AIO PRC Wave1 Fixture ${slot}`,email,password});mode='sign-up';}
      if(!r.ok)return{ok:false,mode,status:r.status,message:r.data?.message||r.data?.error||String(r.data)};
      const s=await fetch('/api/auth/get-session',{credentials:'include',cache:'no-store'});
      const token=s.headers.get('set-auth-jwt');
      return{ok:true,mode,status:r.status,session_status:s.status,token};
    },{email,password,slot});
    if(!auth.ok)throw new Error(`AUTH_FIXTURE_${slot}_FAILED ${JSON.stringify(auth)}`);
    if(!auth.token)throw new Error(`AUTH_FIXTURE_${slot}_JWT_MISSING`);
    const claims=decodeJwt(auth.token);
    const session=await page.evaluate(async()=>{const r=await fetch('/api/a2-session/session_context',{method:'POST',credentials:'include',cache:'no-store'});const t=await r.text();let d=t;try{d=JSON.parse(t)}catch{};return{status:r.status,ok:r.ok,data:d};});
    console.log(JSON.stringify({slot,email,subject_id:claims.sub||null,role:claims.role||null,auth_mode:auth.mode,auth_status:auth.status,session_status:session.status,memberships:Array.isArray(session.data?.memberships)?session.data.memberships:[]}));
  }finally{await ctx.close();await browser.close();}
}
await run('A');
await run('B');
