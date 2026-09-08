import crypto from 'node:crypto';
import fs from 'node:fs';

const BASE=process.env.AIO_E2E_BASE_URL||'http://localhost:3000';
const AUTH_BASE=process.env.NEON_AUTH_BASE_URL;
const DATA_API=process.env.NEON_DATA_API_URL;
const OUT=process.env.AIO_WAVE_E2_AUTH_BOUNDARY_RESULT||'/tmp/wave-e2-auth-boundary.json';
const TENANT='82b1109c-cfac-407b-a722-b80c1255732e';

function assert(v,m){if(!v)throw new Error(m)}
function setCookies(headers){if(typeof headers.getSetCookie==='function')return headers.getSetCookie();const one=headers.get('set-cookie');return one?[one]:[]}
function cookieHeader(cookies){return cookies.map(c=>c.split(';',1)[0]).join('; ')}
async function bodyOf(res){const t=await res.text();try{return JSON.parse(t)}catch{return t}}
function inc(o,k){o[k]=(o[k]||0)+1}
async function rpc(jwt,profile,name,payload){
  const res=await fetch(`${DATA_API}/rpc/${name}`,{method:'POST',cache:'no-store',headers:{authorization:`Bearer ${jwt}`,accept:'application/json','accept-profile':profile,'content-profile':profile,'content-type':'application/json'},body:JSON.stringify(payload||{})});
  return {ok:res.ok,status:res.status,body:await bodyOf(res)};
}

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

  const bind=await rpc(jwt,'api_a2','preview_test_bind_tenant',{p_slot:'A'});
  assert(bind.ok,`TENANT_BIND_FAILED_${bind.status}`);
  const role=await rpc(jwt,'api_a2','preview_test_grant_read_only',{p_slot:'A'});
  assert(role.ok,`READ_ONLY_ROLE_BIND_FAILED_${role.status}`);

  const total=400,concurrency=20;
  const status_distribution={},error_reason_buckets={},role_setting_distribution={};
  const fingerprint_set=new Set();
  let http_failures=0,malformed=0,user_id_missing=0,jwt_sub_missing=0,fingerprint_mismatch=0,request_claims_missing=0,request_headers_missing=0,authorization_header_missing=0,membership_zero=0,role_zero=0,allow_zero=0,permission_false=0,role_not_authenticated=0;
  const anomaly_samples=[];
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
      if(!r.ok){
        http_failures++;
        const code=r.body&&typeof r.body==='object'?String(r.body.code||'NO_CODE'):'NO_CODE';
        const message=r.body&&typeof r.body==='object'?String(r.body.message||'NO_MESSAGE'):String(r.body);
        inc(error_reason_buckets,`${code}:${message}`.slice(0,300));
        if(anomaly_samples.length<30)anomaly_samples.push({seq,status:r.status,reason:`${code}:${message}`.slice(0,160)});
        continue;
      }
      const row=Array.isArray(r.body)?r.body[0]:r.body;
      if(!row||typeof row.user_id_present!=='boolean'||typeof row.jwt_sub_present!=='boolean'||typeof row.permission_allowed!=='boolean'){
        malformed++;
        if(anomaly_samples.length<30)anomaly_samples.push({seq,status:r.status,reason:'MALFORMED_ROW'});
        continue;
      }
      inc(role_setting_distribution,String(row.role_setting||'NULL'));
      if(row.role_setting!=='authenticated')role_not_authenticated++;
      if(!row.user_id_present)user_id_missing++;
      if(!row.jwt_sub_present)jwt_sub_missing++;
      if(row.user_id_fingerprint)fingerprint_set.add(String(row.user_id_fingerprint));
      if(row.user_id_present&&row.jwt_sub_present&&row.user_id_fingerprint!==row.jwt_sub_fingerprint)fingerprint_mismatch++;
      if(!row.request_claims_present)request_claims_missing++;
      if(!row.request_headers_present)request_headers_missing++;
      if(!row.authorization_header_present)authorization_header_missing++;
      if(Number(row.membership_count)===0)membership_zero++;
      if(Number(row.role_count)===0)role_zero++;
      if(Number(row.allow_count)===0)allow_zero++;
      if(row.permission_allowed!==true)permission_false++;
      const anomalous=row.role_setting!=='authenticated'||!row.user_id_present||!row.jwt_sub_present||!row.request_claims_present||!row.request_headers_present||!row.authorization_header_present||Number(row.membership_count)===0||Number(row.role_count)===0||Number(row.allow_count)===0||row.permission_allowed!==true||(row.user_id_present&&row.jwt_sub_present&&row.user_id_fingerprint!==row.jwt_sub_fingerprint);
      if(anomalous&&anomaly_samples.length<30){
        anomaly_samples.push({seq,status:r.status,role_setting:String(row.role_setting||'NULL'),user_id_present:row.user_id_present,jwt_sub_present:row.jwt_sub_present,fingerprint_match:row.user_id_fingerprint&&row.jwt_sub_fingerprint?row.user_id_fingerprint===row.jwt_sub_fingerprint:null,request_claims_present:row.request_claims_present,request_headers_present:row.request_headers_present,authorization_header_present:row.authorization_header_present,membership_count:Number(row.membership_count),role_count:Number(row.role_count),allow_count:Number(row.allow_count),permission_allowed:row.permission_allowed});
      }
    }
  }

  const elapsed=performance.now()-started;
  const pass=http_failures===0&&malformed===0&&status_distribution['200']===total&&Object.keys(status_distribution).length===1&&role_not_authenticated===0&&user_id_missing===0&&jwt_sub_missing===0&&fingerprint_mismatch===0&&request_claims_missing===0&&request_headers_missing===0&&authorization_header_missing===0&&membership_zero===0&&role_zero===0&&allow_zero===0&&permission_false===0;
  const result={
    status:pass?'GOVERNANCE_WAVE_E2_AUTH_BOUNDARY_PASS':'GOVERNANCE_WAVE_E2_AUTH_BOUNDARY_FAIL',
    requests:total,concurrency,http_failures,status_distribution,error_reason_buckets,
    role_setting_distribution,role_not_authenticated,user_id_missing,jwt_sub_missing,fingerprint_mismatch,
    request_claims_missing,request_headers_missing,authorization_header_missing,membership_zero,role_zero,allow_zero,permission_false,
    malformed_rows:malformed,subject_fingerprint_distinct:fingerprint_set.size,anomaly_samples,
    elapsed_ms:Number(elapsed.toFixed(2)),throughput_rps:Number((total/(elapsed/1000)).toFixed(2)),
    jwt_obtained:true,jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false
  };
  fs.writeFileSync(OUT,`${JSON.stringify(result)}\n`,'utf8');
  (pass?console.log:console.error)(JSON.stringify(result));
  if(!pass)process.exit(1);
}

main().catch(e=>{const result={status:'GOVERNANCE_WAVE_E2_AUTH_BOUNDARY_FAIL',reason:String(e?.message||e),jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false};try{fs.writeFileSync(OUT,`${JSON.stringify(result)}\n`,'utf8')}catch{};console.error(JSON.stringify(result));process.exit(1)});
