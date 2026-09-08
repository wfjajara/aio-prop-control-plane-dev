import crypto from 'node:crypto';
import fs from 'node:fs';

const BASE=process.env.AIO_E2E_BASE_URL||'http://localhost:3000';
const AUTH_BASE=process.env.NEON_AUTH_BASE_URL;
const DATA_API=process.env.NEON_DATA_API_URL;
const OUT=process.env.AIO_WAVE_E2_AUTH_BOUNDARY_RESULT||'/tmp/wave-e2-auth-boundary.json';

function assert(v,m){if(!v)throw new Error(m)}
function setCookies(headers){if(typeof headers.getSetCookie==='function')return headers.getSetCookie();const one=headers.get('set-cookie');return one?[one]:[]}
function cookieHeader(cookies){return cookies.map(c=>c.split(';',1)[0]).join('; ')}
async function bodyOf(res){const t=await res.text();try{return JSON.parse(t)}catch{return t}}
function inc(o,k){o[k]=(o[k]||0)+1}
async function rpc(jwt,name,payload){const res=await fetch(`${DATA_API}/rpc/${name}`,{method:'POST',cache:'no-store',headers:{authorization:`Bearer ${jwt}`,accept:'application/json','accept-profile':'api_a2','content-profile':'api_a2','content-type':'application/json'},body:JSON.stringify(payload||{})});return {ok:res.ok,status:res.status,body:await bodyOf(res)}}

async function main(){
  assert(AUTH_BASE&&DATA_API,'ISOLATED_NEON_TARGETS_REQUIRED');
  const email=`wave-e2-boundary-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password=`WaveE2Boundary!${crypto.randomBytes(18).toString('base64url')}a1`;
  const signup=await fetch(`${BASE}/api/auth/sign-up/email`,{method:'POST',headers:{'content-type':'application/json',origin:BASE},body:JSON.stringify({name:'Wave E2 Auth Boundary',email,password}),cache:'no-store'});
  assert(signup.ok,`SIGNUP_FAILED_${signup.status}`);
  const cookie=cookieHeader(setCookies(signup.headers));
  assert(cookie,'SESSION_COOKIE_MISSING');
  const session=await fetch(`${AUTH_BASE}/get-session`,{headers:{cookie,accept:'application/json'},cache:'no-store'});
  const jwt=session.headers.get('set-auth-jwt')||'';
  assert(session.ok&&jwt,'JWT_MISSING');

  const total=400, concurrency=20;
  const status_distribution={}, subject_fingerprint_distribution={};
  let subject_absent=0, malformed=0, http_failures=0;
  const started=performance.now();
  for(let base=0;base<total;base+=concurrency){
    const jobs=[];
    for(let j=0;j<Math.min(concurrency,total-base);j++){
      const seq=base+j;
      jobs.push(rpc(jwt,'auth_context_probe',{p_request_seq:seq,p_correlation_id:crypto.randomUUID()}));
    }
    const rows=await Promise.all(jobs);
    for(const r of rows){
      inc(status_distribution,String(r.status));
      if(!r.ok){http_failures++;continue}
      const row=Array.isArray(r.body)?r.body[0]:r.body;
      if(!row||typeof row.subject_present!=='boolean'){malformed++;continue}
      if(!row.subject_present)subject_absent++;
      if(row.subject_fingerprint)inc(subject_fingerprint_distribution,String(row.subject_fingerprint));
    }
  }
  const elapsed=performance.now()-started;
  const result={
    status:'GOVERNANCE_WAVE_E2_AUTH_BOUNDARY_RESULT',
    jwt_obtained:true,
    jwt_recorded:false,
    cookie_recorded:false,
    subject_recorded:false,
    requests:total,concurrency,
    http_failures,
    status_distribution,
    subject_absent,
    malformed_rows:malformed,
    subject_fingerprint_distinct:Object.keys(subject_fingerprint_distribution).length,
    subject_fingerprint_distribution,
    elapsed_ms:Number(elapsed.toFixed(2)),
    throughput_rps:Number((total/(elapsed/1000)).toFixed(2))
  };
  fs.writeFileSync(OUT,`${JSON.stringify(result)}\n`,'utf8');
  console.log(JSON.stringify(result));
}

main().catch(e=>{const result={status:'GOVERNANCE_WAVE_E2_AUTH_BOUNDARY_FAIL',reason:String(e?.message||e),jwt_recorded:false,cookie_recorded:false,subject_recorded:false};try{fs.writeFileSync(OUT,`${JSON.stringify(result)}\n`,'utf8')}catch{};console.error(JSON.stringify(result));process.exit(1)});
