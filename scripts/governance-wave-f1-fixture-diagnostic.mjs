import crypto from 'node:crypto';

const BASE=process.env.AIO_E2E_BASE_URL||'http://localhost:3000';
const AUTH_BASE=process.env.NEON_AUTH_BASE_URL;
const DATA_API=process.env.NEON_DATA_API_URL;

function assert(v,m){if(!v)throw new Error(m)}
function setCookies(headers){if(typeof headers.getSetCookie==='function')return headers.getSetCookie();const one=headers.get('set-cookie');return one?[one]:[]}
function cookieHeader(cookies){return cookies.map(c=>c.split(';',1)[0]).join('; ')}
async function bodyOf(res){const t=await res.text();try{return JSON.parse(t)}catch{return t}}
function redact(s){return String(s??'').replace(/[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}/g,'[uuid-redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email-redacted]').replace(/Bearer\s+[^\s]+/gi,'Bearer [redacted]').slice(0,240)}
function safeReason(body){if(body&&typeof body==='object'){const code=redact(body.code||body.status||body.error||'OBJECT_ERROR');const message=redact(body.message||body.reason||body.error_description||body.error||'NO_MESSAGE');return`${code}:${message}`.slice(0,360)}return`NON_OBJECT_ERROR:${redact(body)}`.slice(0,360)}
async function rpc(jwt,profile,name,payload){const res=await fetch(`${DATA_API}/rpc/${name}`,{method:'POST',cache:'no-store',headers:{authorization:`Bearer ${jwt}`,accept:'application/json','accept-profile':profile,'content-profile':profile,'content-type':'application/json'},body:JSON.stringify(payload||{})});return{ok:res.ok,status:res.status,body:await bodyOf(res)}}

async function main(){
  assert(AUTH_BASE&&DATA_API,'ISOLATED_NEON_TARGETS_REQUIRED');
  const email=`wave-f1-fixture-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password=`WaveF1!${crypto.randomBytes(18).toString('base64url')}a1`;
  const signup=await fetch(`${BASE}/api/auth/sign-up/email`,{method:'POST',headers:{'content-type':'application/json',origin:BASE},body:JSON.stringify({name:'Wave F.1 Fixture Diagnostic',email,password}),cache:'no-store'});
  assert(signup.ok,`SIGNUP_FAILED_${signup.status}`);
  const cookie=cookieHeader(setCookies(signup.headers));
  assert(cookie,'SESSION_COOKIE_MISSING');
  const upstream=await fetch(`${AUTH_BASE}/get-session`,{headers:{cookie,accept:'application/json'},cache:'no-store'});
  const jwt=upstream.headers.get('set-auth-jwt')||'';
  assert(upstream.ok&&jwt,'JWT_MISSING');

  const bind=await rpc(jwt,'api_a2','preview_test_bind_tenant',{p_slot:'A'});
  const evidence={
    status:bind.ok?'GOVERNANCE_WAVE_F1_FIXTURE_BIND_PASS':'GOVERNANCE_WAVE_F1_FIXTURE_BIND_FAIL',
    bind_http_status:bind.status,
    bind_reason:bind.ok?'OK':safeReason(bind.body),
    jwt_recorded:false,
    cookie_recorded:false,
    subject_recorded:false,
    authorization_value_recorded:false,
    pii_recorded:false
  };
  console.log(JSON.stringify(evidence));
  if(!bind.ok)process.exit(1);
  await fetch(`${BASE}/api/auth/sign-out`,{method:'POST',headers:{cookie,'content-type':'application/json',origin:BASE},body:'{}',cache:'no-store'}).catch(()=>{});
}

try{await main()}catch(e){console.error(JSON.stringify({status:'GOVERNANCE_WAVE_F1_FIXTURE_BIND_FAIL',bind_http_status:null,bind_reason:redact(e?.message||e),jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false,pii_recorded:false}));process.exit(1)}
