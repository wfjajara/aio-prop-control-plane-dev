import crypto from 'node:crypto';
import fs from 'node:fs';

const BASE=process.env.AIO_E2E_BASE_URL||'http://localhost:3000';
const AUTH_BASE=process.env.NEON_AUTH_BASE_URL;
const DATA_API=process.env.NEON_DATA_API_URL;
const EVIDENCE_PATH=process.env.AIO_WAVE_D_PERF_RESULT||'/tmp/wave-d-performance-result.json';
const TENANT_A='82b1109c-cfac-407b-a722-b80c1255732e';

function assert(v,m){if(!v)throw new Error(m)}
function pctl(values,p){if(!values.length)return null;const xs=[...values].sort((a,b)=>a-b);const i=Math.min(xs.length-1,Math.max(0,Math.ceil((p/100)*xs.length)-1));return Number(xs[i].toFixed(2))}
function setCookies(headers){if(typeof headers.getSetCookie==='function')return headers.getSetCookie();const one=headers.get('set-cookie');return one?[one]:[]}
function cookieHeader(cookies){return cookies.map(c=>c.split(';',1)[0]).join('; ')}
async function bodyOf(res){const t=await res.text();try{return JSON.parse(t)}catch{return t}}
function codeOf(body){if(body&&typeof body==='object')return String(body.code||body.status||body.error||'OBJECT_ERROR').slice(0,120);return'NON_OBJECT_ERROR'}
function messageOf(body){if(body&&typeof body==='object')return String(body.message||body.reason||body.error_description||body.error||'NO_MESSAGE').slice(0,240);return String(body??'EMPTY_ERROR').slice(0,240)}
function reasonOf(body){return`${codeOf(body)}:${messageOf(body)}`.slice(0,360)}
function inc(obj,key){obj[key]=(obj[key]||0)+1}
async function rpc(jwt,profile,name,payload){
  const started=performance.now();
  const res=await fetch(`${DATA_API}/rpc/${name}`,{method:'POST',cache:'no-store',headers:{authorization:`Bearer ${jwt}`,accept:'application/json','accept-profile':profile,'content-profile':profile,'content-type':'application/json'},body:JSON.stringify(payload||{})});
  return{ok:res.ok,status:res.status,body:await bodyOf(res),ms:performance.now()-started};
}

async function authContextDiagnostic(jwt){
  const total=400,concurrency=20;
  const statusDistribution={},errorReasons={},roleSettingDistribution={};
  const backendPids=new Set();
  let httpFailures=0,malformedRows=0,roleNotAuthenticated=0,userIdMissing=0,jwtSubMissing=0,fingerprintMismatch=0,requestClaimsMissing=0,requestHeadersMissing=0,authorizationHeaderMissing=0,membershipZero=0,roleZero=0,allowZero=0,permissionFalse=0;
  const anomalies=[];
  const started=performance.now();
  for(let base=0;base<total;base+=concurrency){
    const jobs=[];
    for(let j=0;j<Math.min(concurrency,total-base);j++){
      const seq=base+j;
      jobs.push(rpc(jwt,'api_d2','authz_context_probe_f2',{p_tenant_id:TENANT_A,p_permission_key:'audit.read',p_request_seq:seq,p_correlation_id:crypto.randomUUID()}).then(result=>({seq,result})));
    }
    const rows=await Promise.all(jobs);
    for(const{seq,result:r}of rows){
      inc(statusDistribution,String(r.status));
      if(!r.ok){httpFailures++;inc(errorReasons,reasonOf(r.body));if(anomalies.length<30)anomalies.push({seq,status:r.status,reason:reasonOf(r.body)});continue}
      const row=Array.isArray(r.body)?r.body[0]:r.body;
      if(!row||typeof row.user_id_present!=='boolean'||typeof row.jwt_sub_present!=='boolean'||typeof row.permission_allowed!=='boolean'){malformedRows++;if(anomalies.length<30)anomalies.push({seq,status:r.status,reason:'MALFORMED_ROW'});continue}
      backendPids.add(String(row.backend_pid));
      inc(roleSettingDistribution,String(row.role_setting||'NULL'));
      if(row.role_setting!=='authenticated')roleNotAuthenticated++;
      if(!row.user_id_present)userIdMissing++;
      if(!row.jwt_sub_present)jwtSubMissing++;
      if(row.user_id_present&&row.jwt_sub_present&&row.user_id_fingerprint!==row.jwt_sub_fingerprint)fingerprintMismatch++;
      if(!row.request_claims_present)requestClaimsMissing++;
      if(!row.request_headers_present)requestHeadersMissing++;
      if(!row.authorization_header_present)authorizationHeaderMissing++;
      if(Number(row.membership_count)===0)membershipZero++;
      if(Number(row.role_count)===0)roleZero++;
      if(Number(row.allow_count)===0)allowZero++;
      if(row.permission_allowed!==true)permissionFalse++;
      const anomalous=row.role_setting!=='authenticated'||!row.user_id_present||!row.jwt_sub_present||!row.request_claims_present||!row.request_headers_present||!row.authorization_header_present||Number(row.membership_count)===0||Number(row.role_count)===0||Number(row.allow_count)===0||row.permission_allowed!==true||(row.user_id_present&&row.jwt_sub_present&&row.user_id_fingerprint!==row.jwt_sub_fingerprint);
      if(anomalous&&anomalies.length<30)anomalies.push({seq,backend_pid:row.backend_pid,role_setting:String(row.role_setting||'NULL'),user_id_present:row.user_id_present,jwt_sub_present:row.jwt_sub_present,fingerprint_match:row.user_id_fingerprint&&row.jwt_sub_fingerprint?row.user_id_fingerprint===row.jwt_sub_fingerprint:null,request_claims_present:row.request_claims_present,request_headers_present:row.request_headers_present,authorization_header_present:row.authorization_header_present,membership_count:Number(row.membership_count),role_count:Number(row.role_count),allow_count:Number(row.allow_count),permission_allowed:row.permission_allowed});
    }
  }
  const elapsed=performance.now()-started;
  const pass=httpFailures===0&&malformedRows===0&&statusDistribution['200']===total&&Object.keys(statusDistribution).length===1&&roleNotAuthenticated===0&&userIdMissing===0&&jwtSubMissing===0&&fingerprintMismatch===0&&requestClaimsMissing===0&&requestHeadersMissing===0&&authorizationHeaderMissing===0&&membershipZero===0&&roleZero===0&&allowZero===0&&permissionFalse===0;
  return{status:pass?'GOVERNANCE_WAVE_F_AUTH_CONTEXT_PASS':'GOVERNANCE_WAVE_F_AUTH_CONTEXT_FAIL',pass,requests:total,concurrency,http_failures:httpFailures,status_distribution:statusDistribution,error_reason_buckets:errorReasons,role_setting_distribution:roleSettingDistribution,role_not_authenticated:roleNotAuthenticated,user_id_missing:userIdMissing,jwt_sub_missing:jwtSubMissing,fingerprint_mismatch:fingerprintMismatch,request_claims_missing:requestClaimsMissing,request_headers_missing:requestHeadersMissing,authorization_header_missing:authorizationHeaderMissing,membership_zero:membershipZero,role_zero:roleZero,allow_zero:allowZero,permission_false:permissionFalse,malformed_rows:malformedRows,backend_pid_distinct:backendPids.size,anomaly_samples:anomalies,elapsed_ms:Number(elapsed.toFixed(2)),throughput_rps:Number((total/(elapsed/1000)).toFixed(2)),jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false};
}

async function main(){
  assert(AUTH_BASE&&DATA_API,'ISOLATED_NEON_TARGETS_REQUIRED');
  const email=`wave-f-perf-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
  const password=`WaveFPerf!${crypto.randomBytes(18).toString('base64url')}a1`;
  const signup=await fetch(`${BASE}/api/auth/sign-up/email`,{method:'POST',headers:{'content-type':'application/json',origin:BASE},body:JSON.stringify({name:'Wave F Performance',email,password}),cache:'no-store'});
  assert(signup.ok,`SIGNUP_FAILED_${signup.status}`);
  const cookie=cookieHeader(setCookies(signup.headers));
  assert(cookie,'SESSION_COOKIE_MISSING');
  const upstream=await fetch(`${AUTH_BASE}/get-session`,{headers:{cookie,accept:'application/json'},cache:'no-store'});
  const jwt=upstream.headers.get('set-auth-jwt')||'';
  assert(upstream.ok&&jwt,'JWT_MISSING');

  const bind=await rpc(jwt,'api_a2','preview_test_bind_tenant',{p_slot:'A'});
  assert(bind.ok,`TENANT_BIND_FAILED_${bind.status}`);
  const role=await rpc(jwt,'api_a2','preview_test_grant_read_only',{p_slot:'A'});
  assert(role.ok,`READ_ONLY_ROLE_BIND_FAILED_${role.status}`);
  const roleRow=Array.isArray(role.body)?role.body[0]:role.body;
  assert(roleRow?.role_key==='read_only_executive','WRONG_VALIDATION_ROLE');

  const authContext=await authContextDiagnostic(jwt);
  console.log(JSON.stringify(authContext));
  assert(authContext.pass===true,'AUTH_CONTEXT_F2_FAIL_CLOSED');

  const integrity=await rpc(jwt,'api_d2','audit_integrity_probe',{p_tenant_id:TENANT_A});
  assert(integrity.ok,`AUDIT_INTEGRITY_RPC_FAILED_${integrity.status}`);
  const ir=Array.isArray(integrity.body)?integrity.body[0]:integrity.body;
  assert(ir?.update_blocked===true,'AUDIT_UPDATE_NOT_BLOCKED');
  assert(ir?.delete_blocked===true,'AUDIT_DELETE_NOT_BLOCKED');
  assert(ir?.row_intact===true,'AUDIT_ROW_NOT_INTACT');
  assert(ir?.chain_reproducible===true,'AUDIT_CHAIN_NOT_REPRODUCIBLE');
  assert(Number(ir?.event_count)===Number(ir?.chained_count),'AUDIT_CHAIN_COUNT_MISMATCH');

  for(let i=0;i<10;i++){const w=await rpc(jwt,'api_d2','audit_recent',{p_tenant_id:TENANT_A,p_limit:50});assert(w.ok,`ADMIN_WARMUP_FAILED_${w.status}`)}
  const admin=[];
  for(let i=0;i<120;i++){const r=await rpc(jwt,'api_d2','audit_recent',{p_tenant_id:TENANT_A,p_limit:50});assert(r.ok,`ADMIN_SAMPLE_FAILED_${r.status}_${reasonOf(r.body)}`);admin.push(r.ms)}
  const adminP95=pctl(admin,95);
  assert(adminP95<800,`ADMIN_P95_GATE_FAILED_${adminP95}`);

  for(let i=0;i<10;i++){const w=await rpc(jwt,'api_d2','audit_search_probe',{p_tenant_id:TENANT_A,p_query:'needle',p_limit:50,p_offset:(i%3)*50});assert(w.ok,`SEARCH_WARMUP_FAILED_${w.status}`)}
  const search=[];
  for(let i=0;i<120;i++){const r=await rpc(jwt,'api_d2','audit_search_probe',{p_tenant_id:TENANT_A,p_query:'needle',p_limit:50,p_offset:(i%5)*50});assert(r.ok,`SEARCH_SAMPLE_FAILED_${r.status}_${reasonOf(r.body)}`);assert(Array.isArray(r.body)&&r.body.length<=50,'SEARCH_PAGINATION_LIMIT_BROKEN');search.push(r.ms)}
  const searchP95=pctl(search,95);

  const total=400,concurrency=20;
  const loadTimes=[],successTimes=[];
  const statusDistribution={},errorCodes={},errorMessages={},errorReasons={};
  const failureSamples=[];
  const successByOperation={audit_recent:0,audit_search_probe:0};
  let failures=0,authJwtContextMissing=0;
  const started=performance.now();
  for(let base=0;base<total;base+=concurrency){
    const jobs=[];
    for(let j=0;j<Math.min(concurrency,total-base);j++){
      const seq=base+j;
      const operation=seq%2===0?'audit_recent':'audit_search_probe';
      const correlationId=crypto.randomUUID();
      const promise=operation==='audit_recent'?rpc(jwt,'api_d2','audit_recent',{p_tenant_id:TENANT_A,p_limit:50}):rpc(jwt,'api_d2','audit_search_probe',{p_tenant_id:TENANT_A,p_query:'needle',p_limit:50,p_offset:(seq%5)*50});
      jobs.push(promise.then(result=>({seq,operation,correlation_id:correlationId,result})));
    }
    const rows=await Promise.all(jobs);
    for(const item of rows){
      const r=item.result;
      loadTimes.push(r.ms);inc(statusDistribution,String(r.status));
      if(r.ok){successTimes.push(r.ms);successByOperation[item.operation]++}
      else{failures++;const code=codeOf(r.body),message=messageOf(r.body);if(message.includes('AUTH_JWT_CONTEXT_MISSING'))authJwtContextMissing++;inc(errorCodes,code);inc(errorMessages,message);inc(errorReasons,`${code}:${message}`.slice(0,360));if(failureSamples.length<50)failureSamples.push({seq:item.seq,operation:item.operation,correlation_id:item.correlation_id,status:r.status,code,message,ms:Number(r.ms.toFixed(2))})}
    }
  }
  const elapsed=performance.now()-started;
  const errorRate=Number(((failures/total)*100).toFixed(3));
  const load={requests:total,concurrency,failures,error_rate_pct:errorRate,auth_jwt_context_missing:authJwtContextMissing,status_distribution:statusDistribution,success_by_operation:successByOperation,error_code_buckets:errorCodes,error_message_buckets:errorMessages,error_reason_buckets:errorReasons,failure_samples:failureSamples,successful_latency:{samples:successTimes.length,p50_ms:pctl(successTimes,50),p95_ms:pctl(successTimes,95)},all_latency:{samples:loadTimes.length,p50_ms:pctl(loadTimes,50),p95_ms:pctl(loadTimes,95)},elapsed_ms:Number(elapsed.toFixed(2)),throughput_rps:Number((total/(elapsed/1000)).toFixed(2)),secrets_recorded:false};

  const checkpoint={status:'GOVERNANCE_WAVE_F_LOAD_CHECKPOINT',isolated:true,tenant:TENANT_A,auth_context:authContext,validation_rbac:{role:'read_only_executive',permission:'audit.read',mutation_capability:false},audit_integrity:{update_blocked:ir.update_blocked,delete_blocked:ir.delete_blocked,row_intact:ir.row_intact,event_count:Number(ir.event_count),chained_count:Number(ir.chained_count),chain_reproducible:ir.chain_reproducible},admin:{samples:admin.length,p50_ms:pctl(admin,50),p95_ms:adminP95,threshold_ms:800},search:{samples:search.length,p50_ms:pctl(search,50),p95_ms:searchP95,pagination:'limit<=50 + offset exercised',surface:'validation audit search probe; not generic launch search',d10_24_status:'OPEN_SOURCE_FEASIBLE'},load};
  fs.writeFileSync(EVIDENCE_PATH,`${JSON.stringify(checkpoint)}\n`,'utf8');
  console.log(JSON.stringify(checkpoint));

  assert(total===400&&concurrency===20,'LOAD_CONTRACT_CHANGED');
  assert(failures===0,'LOAD_NOT_400_OF_400');
  assert(errorRate===0,'LOAD_ERROR_RATE_NOT_ZERO');
  assert(authJwtContextMissing===0,'AUTH_JWT_CONTEXT_MISSING_PRESENT');
  assert(adminP95<800,`ADMIN_P95_GATE_FAILED_${adminP95}`);
  assert(ir.update_blocked===true&&ir.delete_blocked===true&&ir.row_intact===true&&ir.chain_reproducible===true,'AUDIT_INTEGRITY_GATE_FAILED');

  await fetch(`${BASE}/api/auth/sign-out`,{method:'POST',headers:{cookie,'content-type':'application/json',origin:BASE},body:'{}',cache:'no-store'}).catch(()=>{});
  const result={...checkpoint,status:'GOVERNANCE_WAVE_D_PERFORMANCE_PASS'};
  const line=JSON.stringify(result);
  fs.writeFileSync(EVIDENCE_PATH,`${line}\n`,'utf8');
  console.log(line);
}

try{await main()}catch(e){let checkpoint=null;try{checkpoint=JSON.parse(fs.readFileSync(EVIDENCE_PATH,'utf8').trim())}catch{}const failure={status:'GOVERNANCE_WAVE_D_PERFORMANCE_FAIL',reason:String(e?.message||e),isolated:true,checkpoint,jwt_recorded:false,cookie_recorded:false,subject_recorded:false,authorization_value_recorded:false};try{fs.writeFileSync(EVIDENCE_PATH,`${JSON.stringify(failure)}\n`,'utf8')}catch{}console.error(JSON.stringify(failure));process.exit(1)}
