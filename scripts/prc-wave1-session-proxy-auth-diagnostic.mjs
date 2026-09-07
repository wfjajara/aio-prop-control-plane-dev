import crypto from 'node:crypto';
import { chromium } from 'playwright';

const BASE='https://aio-prop-control-plane-dev.vercel.app';
function fixturePassword(slot){return `P4G!${crypto.createHash('sha256').update(`aio-prod-safe-20260907-${slot}`).digest('base64url').slice(0,26)}a1`;}
async function run(slot){
  const browser=await chromium.launch({headless:true});
  const ctx=await browser.newContext();
  const page=await ctx.newPage();
  const email=`aio-prod-safe-${slot.toLowerCase()}-20260907-closure@example.test`;
  try{
    await page.goto(`${BASE}/auth-bridge`,{waitUntil:'domcontentloaded',timeout:120000});
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Senha').fill(fixturePassword(slot));
    const p=page.waitForResponse(r=>r.url().includes('/api/auth/sign-in/email')&&r.request().method()==='POST',{timeout:30000});
    await page.getByRole('button',{name:'Entrar'}).click();
    const sr=await p;
    const st=await sr.text(); let sd=null; try{sd=JSON.parse(st)}catch{}
    await page.waitForTimeout(1000);
    const session=await page.evaluate(async()=>{const r=await fetch('/api/a2-session/session_context',{method:'POST',credentials:'include',cache:'no-store'});const t=await r.text();let d=t;try{d=JSON.parse(t)}catch{};return{status:r.status,ok:r.ok,data:d};});
    console.log(JSON.stringify({slot,signin_status:sr.status(),signin_ok:sr.ok(),signin_keys:sd&&typeof sd==='object'?Object.keys(sd):[],signin_message:sd?.message||sd?.error||null,session_status:session.status,session_ok:session.ok,session_data:session.data,body:(await page.locator('body').innerText()).slice(0,700)}));
  }finally{await ctx.close();await browser.close();}
}
await run('A');
await run('B');
