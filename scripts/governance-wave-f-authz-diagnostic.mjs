import crypto from 'node:crypto';
import fs from 'node:fs';

const BASE=process.env.AIO_E2E_BASE_URL||'http://localhost:3000';
const AUTH_BASE=process.env.NEON_AUTH_BASE_URL;
const DATA_API=process.env.NEON_DATA_API_URL;
const OUT=process.env.AIO_WAVE_F_DIAG_RESULT||'/tmp/wave-f-authz-diagnostic.json';
const TENANT='82b1109c-cfac-407b-a722-b80c1255732e';

function assert(v,m){if(!v)throw new Error(m)}
function setCookies(headers){if(typeof headers.getSetCookie==='function')return headers.getSetCookie();const one=headers.get('set-cookie');return one?[one]:[]}
function cookieHeader(cookies){return cookies.map(c=>c.split(';',1)[0]).join('; ')}
async function bodyOf(res){const t=await res.text();try{return JSON.parse(t)}catch{return t}}
function inc(o,k){o[k]=(o[k]||0)+1}
async function rpc(jwt,profile,name,payload){
  const started=performance.now();
  const res=await fetch(`${DATA_API}/rpc/${name}`,{method:'POST',cache:'no-store',headers:{authorization:`Bearer ${jwt}`,accept:'application/json','accept-profile':profile,'content-profile':profile,'content-type':'application/json'},body:JSON.stringify(payload||{})});
  return {ok:res.ok,status:res.status,body:await bodyOf(res),ms:performance.now()-started};
}

async function main(){
  assert(AUTH_BASE&&DATA_API,'ISOLATED_NEON_TARGETS_REQUIRED');
  const email=`wave-f-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password=`WaveF!${crypto.randomBytes(18).toString('base64url')}a1`;
  const signup=await fetch(`${BASE}/api/auth/sign-up/email`,{method:'POST',headers:{'content-type':'application/json',origin:BASE},body:JSON.stringify({name:'Wave F AuthZ Diagnostic',email,password}),cache:'no-store'});
  assert(signup.ok,`SIGNUP_FAILED_${signup.status}`);
  const cookie=cookieHeader(setCookies(signup.headers));
  assert(cookie,'SESSION_COOKIE_MISSING');
  const session=await fetch(`${AUTH_BASE}/get-session`,{headers:{cookie,accept:'application/json'},cache:'no-store'});
  const jwt=session.headers.get('set-auth-jwt')||'';
  assert(session.ok&&jwt,'JWT_MISSING');

  const bind=await rpc(jwt,'api_a2','preview_test_bind_tenant',{p_slot:'A'});
  assert(bind.ok,`TENANT_BIND_FAILED_${bind.status}`);
  const role=await rpc(jwt,'api_a2','preview_test_grant_read_only',{p_slot:'A'});
  assert(role.ok,`READ_ONLY_ROLE_BIND_FAILED_${role.status}`);

  const total=400,concurrency=20;
  const status_distribution={},error_reason_buckets={},backend_pid_distribution={},role_setting_distribution={};
  let http_failures=0,user_id_missing=0,jwt_sub_missing=0,both_missing=0,user_id_missing_jwt_present=0,jwt_missing_user_present=0,fingerprint_mismatch=0,request_claims_missing=0,request_headers_missing=0,authorization_header_missing=0,membership_zero=0,role_zero=0,allow_zero=0,permission_false=0,malformed=0,role_not_authenticated=0;
  const samples=[];
  const started=performance.now();
  for(let base=0;base<total;base+=concurrency){
    const jobs=[];
    for(let j=0;j<Math.min(concurrency,total-base);j++){
      const seq=base+j;
      jobs.push(rpc(jwt,'api_d2','authz_context_probe_f2',{p_tenant_id:TENANT,p_permission_key:'audit.read',p_request_seq:seq,p_correlation_id:crypto.randomUUID()}).then(result=>({seq,result})));
    }
    const rows=await Promise.all(jobs);
    for(const {seq,result:r} of rows){
      inc(status_distribution,String(r.status));
      if(!r.ok){http_failures++;inc(error_reason_buckets,`${r.body?.code||'NO_CODE'}:${r.body?.message||String(r.body)}`.slice(0,300));if(samples.length<60)samples.push({seq,status:r.status,reason:`${r.body?.code||'NO_CODE'}:${r.body?.message||String(r.body)}`.slice(0,160)});continue}
      const row=Array.isArray(r.body)?r.body[0]:r.body;
      if(!row||typeof row.user_id_present!=='boolean'||typeof row.jwt_sub_present!=='boolean'||typeof row.permission_allowed!=='boolean'){malformed++;if(samples.length<60)samples.push({seq,status:r.status,reason:'MALFORMED_ROW'});continue}
      inc(backend_pid_distribution,String(row.backend_pid));
      inc(role_setting_distribution,String(row.role_setting||'NULL'));
      if(row.role_setting!=='authenticated')role_not_authenticated++;
      if(!row.user_id_present)user_id_missing++;
      if(!row.jwt_sub_present)jwt_sub_missing++;
      if(!row.user_id_present&&!row.jwt_sub_present)both_missing++;
      if(!row.user_id_present&&row.jwt_sub_present)user_id_missing_jwt_present++;
      if(row.user_id_present&&!row.jwt_sub_present)jwt_missing_user_present++;
      if(row.user_id_present&&row.jwt_sub_present&&row.user_id_fingerprint!==row.jwt_sub_fingerprint)fingerprint_mismatch++;
      if(!row.request_claims_present)request_claims_missing++;
      if(!row.request_headers_present)request_headers_missing++;
      if(!row.authorization_header_present)authorization_header_missing++;
      if(Number(row.membership_count)===0)membership_zero++;
      if(Number(row.role_count)===0)role_zero++;
      if(Number(row.allow_count)===0)allow_zero++;
      if(row.permission_allowed!==true)permission_false++;
      const anomalous=row.role_setting!=='authenticated'||!row.user_id_present||!row.jwt_sub_present||!row.request_claims_present||!row.request_headers_present||!row.authorization_header_present||row.permission_allowed!==true||Number(row.membership_count)===0||Number(row.role_count)===0||Number(row.allow_count)===0||(row.user_id_present&&row.jwt_sub_present&&row.user_id_fingerprint!==row.jwt_sub_fingerprint);
      if(samples.length<60&&anomalous){samples.push({seq,backend_pid:row.backend_pid,role_setting:row.role_setting,user_id_present:row.user_id_present,jwt_sub_present:row.jwt_sub_present,fingerprint_match:row.user_id_fingerprint&&row.jwt_sub_fingerprint?row.user_id_fingerprint===row.jwt_sub_fingerprint:null,request_claims_present:row.request_claims_present,request_headers_present:row.request_headers_present,authorization_header_present:row.authorization_header_present,membership_count:Number(row.membership_count),role_count:Number(row.role_count),allow_count:Number(row.allow_count),permission_allowed:row.permission_allowed})}
    }
  }
  const elapsed=performance.now()-started;
  const pass=http_failures===0&&malformed===0&&status_distribution['200']===total&&Object.keys(status_distribution).length===1&&role_not_authenticated===0&&user_id_missing===0&&jwt_sub_missing===0&&fingerprint_mismatch===0&&request_claims_missing===0&&request_headers_missing===0&&authorization_header_missing===0&&membership_zero===0&&role_zero===0&&allow_zero===0&&permission_false===0;
  const result={status:pass?'GOVERNANCE_WAVE_F_AUTHZ_DIAGNOSTIC_PASS':'GOVERNANCE_WAVE_F_AUTHZ_DIAGNOSTIC_FAIL',requests:total,concurrency,http_failures,status_distribution,error_reason_buckets,role_not_authenticated,user_id_missing,jwt_sub_missing,both_missing,user_id_missing_jwt_present,jwt_missing_user_present,fingerprint_mismatch,request_claims_missing,request_headers_missing,authorization_header_missing,membership_zero,role_zero,allow_zero,permission_false,malformed_rows:malformed,backend_pid_distinct:Object.keys(backend_pid_distribution).length,backend_pid_distribution,role_setting_distribution,anomaly_samples:samples,elapsed_ms:Number(elapsed.toFixed(2)),throughput_rps:Number((total/(elapsed/1000)).toFixed(2)),jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false};
  fs.writeFileSync(OUT,`${JSON.stringify(result)}\n`,'utf8');
  (pass?console.log:console.error)(JSON.stringify(result));
  if(!pass)process.exit(1);
}

try{await main()}catch(e){const result={status:'GOVERNANCE_WAVE_F_AUTHZ_DIAGNOSTIC_FAIL',reason:String(e?.message||e),jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false};try{fs.writeFileSync(OUT,`${JSON.stringify(result)}\n`,'utf8')}catch{};console.error(JSON.stringify(result));process.exit(1)}
