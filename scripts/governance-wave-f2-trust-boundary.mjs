import crypto from 'node:crypto';
import fs from 'node:fs';

const OUT=process.env.AIO_WAVE_F2_RESULT||'/tmp/governance-wave-f2-trust-boundary.json';
const DIAG_REQUESTS=400;
const DIAG_CONCURRENCY=20;

const targets=[
  {label:'wave_c',branch_id:'br-proud-term-acj06bs5',auth_base:process.env.WAVE_C_AUTH_BASE_URL,data_api:process.env.WAVE_C_DATA_API_URL},
  {label:'wave_f1',branch_id:'br-morning-pond-ac0vnb5c',auth_base:process.env.WAVE_F1_AUTH_BASE_URL,data_api:process.env.WAVE_F1_DATA_API_URL}
];

function assert(v,m){if(!v)throw new Error(m)}
function sha(v){return crypto.createHash('sha256').update(String(v)).digest('hex').slice(0,20)}
function b64json(seg){return JSON.parse(Buffer.from(seg,'base64url').toString('utf8'))}
function setCookies(headers){if(typeof headers.getSetCookie==='function')return headers.getSetCookie();const one=headers.get('set-cookie');return one?[one]:[]}
function cookieHeader(cookies){return cookies.map(c=>c.split(';',1)[0]).join('; ')}
async function bodyOf(res){const t=await res.text();try{return JSON.parse(t)}catch{return t}}
function redact(s){return String(s??'').replace(/[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}/g,'[uuid-redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email-redacted]').replace(/Bearer\s+[^\s]+/gi,'Bearer [redacted]').slice(0,280)}
function safeReason(body){if(body&&typeof body==='object')return`${redact(body.code||body.status||body.error||'OBJECT_ERROR')}:${redact(body.message||body.reason||body.error_description||body.error||'NO_MESSAGE')}`.slice(0,360);return`NON_OBJECT_ERROR:${redact(body)}`.slice(0,360)}
function safeCode(body){if(body&&typeof body==='object')return redact(body.code||body.status||body.error||'OBJECT_ERROR').slice(0,80);return 'NON_OBJECT_ERROR'}
function issuerHost(iss){try{return new URL(String(iss)).host}catch{return null}}
function normalizedAudience(aud){if(Array.isArray(aud))return aud.map(String).sort();if(aud==null)return null;return String(aud)}
function inc(o,k){o[k]=(o[k]||0)+1}

async function rpc(dataApi,jwt){
  const res=await fetch(`${dataApi}/rpc/authz_context_probe_f2_provider`,{
    method:'POST',cache:'no-store',
    headers:{authorization:`Bearer ${jwt}`,accept:'application/json','accept-profile':'api_a2','content-profile':'api_a2','content-type':'application/json'},
    body:'{}'
  });
  return {ok:res.ok,status:res.status,body:await bodyOf(res)};
}

function contextFrom(row){
  if(!row||typeof row!=='object')return null;
  return {
    role_setting:row.role_setting??null,
    request_claims_present:row.request_claims_present===true,
    request_headers_present:row.request_headers_present===true,
    authorization_header_present:row.authorization_header_present===true,
    pg_session_jwk_present:row.pg_session_jwk_present===true,
    pg_session_jwt_present:row.pg_session_jwt_present===true,
    auth_jwt_call_ok:row.auth_jwt_call_ok===true,
    auth_jwt_present:row.auth_jwt_present===true,
    auth_jwt_sub_present:row.auth_jwt_sub_present===true,
    auth_user_id_call_ok:row.auth_user_id_call_ok===true,
    auth_user_id_present:row.auth_user_id_present===true
  };
}

function classify(meta,jwks,probe){
  if(!meta.parsed)return 'JWT_EMISSION_INVALID';
  if(!meta.sub_present||!meta.exp_present)return 'JWT_EMISSION_REQUIRED_CLAIMS_MISSING';
  if(!jwks.ok)return 'BRANCH_JWKS_UNAVAILABLE';
  if(meta.kid_present&&!jwks.jwt_kid_in_branch_jwks)return 'JWT_KID_NOT_IN_BRANCH_JWKS';
  if(!probe.ok&&[401,403].includes(probe.http_status))return 'DATA_API_JWT_VERIFICATION_REJECTED';
  if(!probe.ok)return 'DATA_API_PREBIND_PROBE_HTTP_ERROR';
  const p=probe.context||{};
  if(p.pg_session_jwk_present&&p.request_claims_present&&!p.pg_session_jwt_present&&!p.auth_jwt_sub_present)return 'PG_SESSION_JWT_RUNTIME_GUC_MISSING';
  if(p.authorization_header_present===true&&p.request_claims_present===false&&meta.sub_present&&(!meta.kid_present||jwks.jwt_kid_in_branch_jwks))return 'POSTGREST_CONTEXT_INJECTION_DEFECT';
  if(p.request_claims_present===true&&p.auth_jwt_sub_present===true&&p.auth_user_id_present===false)return 'PG_SESSION_JWT_USER_ID_DEFECT';
  if(p.request_headers_present===true&&p.authorization_header_present===false)return 'AUTHORIZATION_HEADER_CONTEXT_MISSING';
  if(p.role_setting!==meta.role)return 'JWT_ROLE_MAPPING_MISMATCH';
  if(p.request_claims_present&&p.request_headers_present&&p.authorization_header_present&&p.auth_jwt_call_ok&&p.auth_jwt_present&&p.auth_jwt_sub_present&&p.auth_user_id_call_ok&&p.auth_user_id_present)return 'BOUNDARY_HEALTHY';
  return 'CONTEXT_PROPAGATION_INCOMPLETE';
}

async function stressPrebind(dataApi,jwt,expectedRole){
  const status_distribution={};
  const error_code_buckets={};
  let http_failures=0,malformed_rows=0,role_not_expected=0,request_claims_missing=0,request_headers_missing=0,authorization_header_missing=0,pg_session_jwk_missing=0,pg_session_jwt_missing=0,jwk_present_jwt_missing=0,auth_jwt_call_fail=0,auth_jwt_missing=0,auth_jwt_sub_missing=0,auth_user_id_call_fail=0,auth_user_id_missing=0;
  const anomaly_samples=[];
  const started=performance.now();

  for(let base=0;base<DIAG_REQUESTS;base+=DIAG_CONCURRENCY){
    const jobs=[];
    const width=Math.min(DIAG_CONCURRENCY,DIAG_REQUESTS-base);
    for(let j=0;j<width;j++){
      const seq=base+j;
      jobs.push(rpc(dataApi,jwt).then(result=>({seq,result})));
    }
    const batch=await Promise.all(jobs);
    for(const {seq,result:r} of batch){
      inc(status_distribution,String(r.status));
      if(!r.ok){
        http_failures++;
        const code=safeCode(r.body);
        inc(error_code_buckets,code);
        if(anomaly_samples.length<40)anomaly_samples.push({seq,http_status:r.status,error_code:code});
        continue;
      }
      const row=Array.isArray(r.body)?r.body[0]:r.body;
      const p=contextFrom(row);
      if(!p){
        malformed_rows++;
        if(anomaly_samples.length<40)anomaly_samples.push({seq,http_status:r.status,malformed:true});
        continue;
      }
      if(p.role_setting!==expectedRole)role_not_expected++;
      if(!p.request_claims_present)request_claims_missing++;
      if(!p.request_headers_present)request_headers_missing++;
      if(!p.authorization_header_present)authorization_header_missing++;
      if(!p.pg_session_jwk_present)pg_session_jwk_missing++;
      if(!p.pg_session_jwt_present)pg_session_jwt_missing++;
      if(p.pg_session_jwk_present&&!p.pg_session_jwt_present)jwk_present_jwt_missing++;
      if(!p.auth_jwt_call_ok)auth_jwt_call_fail++;
      if(!p.auth_jwt_present)auth_jwt_missing++;
      if(!p.auth_jwt_sub_present)auth_jwt_sub_missing++;
      if(!p.auth_user_id_call_ok)auth_user_id_call_fail++;
      if(!p.auth_user_id_present)auth_user_id_missing++;
      const anomalous=p.role_setting!==expectedRole||!p.request_claims_present||!p.request_headers_present||!p.authorization_header_present||!p.pg_session_jwk_present||!p.pg_session_jwt_present||!p.auth_jwt_call_ok||!p.auth_jwt_present||!p.auth_jwt_sub_present||!p.auth_user_id_call_ok||!p.auth_user_id_present;
      if(anomalous&&anomaly_samples.length<40)anomaly_samples.push({seq,http_status:r.status,...p});
    }
  }

  const elapsed=performance.now()-started;
  let classification='CONCURRENT_PREBIND_BOUNDARY_HEALTHY';
  if(jwk_present_jwt_missing>0&&auth_jwt_sub_missing>0)classification='CONCURRENT_PG_SESSION_JWT_RUNTIME_GUC_MISSING';
  else if(http_failures>0)classification='CONCURRENT_DATA_API_HTTP_ERROR';
  else if(request_claims_missing>0||request_headers_missing>0||authorization_header_missing>0||auth_jwt_missing>0||auth_jwt_sub_missing>0)classification='CONCURRENT_CONTEXT_INJECTION_DEFECT';
  else if(auth_user_id_call_fail>0||auth_user_id_missing>0)classification='CONCURRENT_PG_SESSION_JWT_USER_ID_DEFECT';
  else if(role_not_expected>0)classification='CONCURRENT_JWT_ROLE_MAPPING_DEFECT';
  else if(auth_jwt_call_fail>0||malformed_rows>0)classification='CONCURRENT_CONTEXT_PROBE_DEFECT';

  return {classification,requests:DIAG_REQUESTS,concurrency:DIAG_CONCURRENCY,status_distribution,error_code_buckets,http_failures,malformed_rows,role_not_expected,request_claims_missing,request_headers_missing,authorization_header_missing,pg_session_jwk_missing,pg_session_jwt_missing,jwk_present_jwt_missing,auth_jwt_call_fail,auth_jwt_missing,auth_jwt_sub_missing,auth_user_id_call_fail,auth_user_id_missing,anomaly_samples,elapsed_ms:Number(elapsed.toFixed(2)),throughput_rps:Number((DIAG_REQUESTS/(elapsed/1000)).toFixed(2)),retry_added:false,tolerance_changed:false,membership_required:false,subject_has_permission_called:false,jwk_value_recorded:false,jwt_runtime_value_recorded:false,authorization_value_recorded:false,headers_recorded:false,subject_recorded:false,pii_recorded:false};
}

async function inspectTarget(t){
  assert(t.auth_base&&t.data_api,`${t.label.toUpperCase()}_TARGETS_REQUIRED`);
  const origin=new URL(t.auth_base).origin;
  const email=`wave-f2-${t.label}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password=`WaveF2!${crypto.randomBytes(18).toString('base64url')}a1`;
  const jwksRes=await fetch(`${t.auth_base}/.well-known/jwks.json`,{headers:{accept:'application/json'},cache:'no-store'});
  const jwksBody=await bodyOf(jwksRes);
  const signup=await fetch(`${t.auth_base}/sign-up/email`,{method:'POST',cache:'no-store',headers:{'content-type':'application/json',accept:'application/json',origin},body:JSON.stringify({name:'Wave F.2 Trust Boundary Diagnostic',email,password})});
  if(!signup.ok)throw new Error(`${t.label.toUpperCase()}_SIGNUP_FAILED_${signup.status}_${safeReason(await bodyOf(signup))}`);
  const cookie=cookieHeader(setCookies(signup.headers));
  assert(cookie,`${t.label.toUpperCase()}_SESSION_COOKIE_MISSING`);
  const session=await fetch(`${t.auth_base}/get-session`,{headers:{cookie,accept:'application/json',origin},cache:'no-store'});
  const jwt=session.headers.get('set-auth-jwt')||'';
  assert(session.ok&&jwt,`${t.label.toUpperCase()}_JWT_MISSING_${session.status}`);

  const parts=jwt.split('.');
  let header={},payload={},parsed=false;
  try{assert(parts.length===3,'JWT_SEGMENTS_INVALID');header=b64json(parts[0]);payload=b64json(parts[1]);parsed=true}catch{}
  const rawKid=parsed&&header.kid!=null?String(header.kid):null;
  const jwksKeys=jwksRes.ok&&jwksBody&&typeof jwksBody==='object'&&Array.isArray(jwksBody.keys)?jwksBody.keys:[];
  const jwksKidValues=jwksKeys.map(k=>k?.kid).filter(k=>k!=null).map(String);
  const meta={parsed,alg:parsed&&header.alg!=null?String(header.alg):null,kid_present:rawKid!==null,kid_fingerprint:rawKid===null?null:sha(rawKid),issuer_host:parsed?issuerHost(payload.iss):null,audience:parsed?normalizedAudience(payload.aud):null,role:parsed&&payload.role!=null?String(payload.role):null,claim_key_set:parsed?Object.keys(payload).sort():[],sub_present:parsed&&payload.sub!=null&&String(payload.sub)!=='',exp_present:parsed&&payload.exp!=null,token_recorded:false,subject_recorded:false,cookie_recorded:false,pii_recorded:false};
  const jwks={ok:jwksRes.ok,http_status:jwksRes.status,key_count:jwksKeys.length,key_alg_set:[...new Set(jwksKeys.map(k=>k?.alg).filter(Boolean).map(String))].sort(),kid_fingerprints:jwksKidValues.map(sha).sort(),jwt_kid_in_branch_jwks:rawKid===null?null:jwksKidValues.includes(rawKid),raw_kid_recorded:false,raw_key_material_recorded:false};

  const probeRaw=await rpc(t.data_api,jwt);
  const row=probeRaw.ok?(Array.isArray(probeRaw.body)?probeRaw.body[0]:probeRaw.body):null;
  const context=contextFrom(row);
  const probe={ok:probeRaw.ok,http_status:probeRaw.status,reason:probeRaw.ok?'OK':safeReason(probeRaw.body),context};
  const classification=classify(meta,jwks,probe);
  const concurrent_prebind=await stressPrebind(t.data_api,jwt,meta.role);
  return {label:t.label,branch_id:t.branch_id,auth_host:new URL(t.auth_base).host,data_api_host:new URL(t.data_api).host,jwt_metadata:meta,jwks,provider_guc_probe:probe,classification,concurrent_prebind,authorization_value_recorded:false,headers_recorded:false,jwk_value_recorded:false,jwt_runtime_value_recorded:false,promotion_credit:false};
}

function aggregate(results){
  const states=results.map(r=>`${r.label.toUpperCase()}_${r.classification}__${r.concurrent_prebind?.classification||'UNKNOWN'}`);
  const healthy=results.every(r=>r.classification==='BOUNDARY_HEALTHY'&&r.concurrent_prebind?.classification==='CONCURRENT_PREBIND_BOUNDARY_HEALTHY');
  return healthy?'BOTH_CONCURRENT_PREBIND_BOUNDARIES_HEALTHY':states.join('__');
}

async function main(){
  const results=[];
  for(const target of targets)results.push(await inspectTarget(target));
  const comparison=aggregate(results);
  const pass=comparison==='BOTH_CONCURRENT_PREBIND_BOUNDARIES_HEALTHY';
  const out={status:pass?'GOVERNANCE_WAVE_F2_TRUST_BOUNDARY_PASS':'GOVERNANCE_WAVE_F2_TRUST_BOUNDARY_FAIL',comparison,targets:results,no_membership_required:true,subject_has_permission_called:false,diagnostic_prebind_requests:DIAG_REQUESTS,diagnostic_prebind_concurrency:DIAG_CONCURRENCY,retry_added:false,tolerance_changed:false,load_changed:false,production_mutation:false,promotion_credit:false,jwk_value_recorded:false,jwt_runtime_value_recorded:false,jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false,pii_recorded:false};
  fs.writeFileSync(OUT,`${JSON.stringify(out)}\n`,'utf8');
  (pass?console.log:console.error)(JSON.stringify(out));
  if(!pass)process.exit(1);
}

try{await main()}catch(e){
  const out={status:'GOVERNANCE_WAVE_F2_TRUST_BOUNDARY_FAIL',comparison:'DIAGNOSTIC_EXECUTION_ERROR',reason:redact(e?.message||e),diagnostic_prebind_requests:DIAG_REQUESTS,diagnostic_prebind_concurrency:DIAG_CONCURRENCY,production_mutation:false,promotion_credit:false,jwk_value_recorded:false,jwt_runtime_value_recorded:false,jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false,pii_recorded:false};
  try{fs.writeFileSync(OUT,`${JSON.stringify(out)}\n`,'utf8')}catch{}
  console.error(JSON.stringify(out));
  process.exit(1);
}
