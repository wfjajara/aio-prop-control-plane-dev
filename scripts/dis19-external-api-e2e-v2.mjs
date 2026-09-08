import crypto from "node:crypto";
import { chromium } from "playwright";

const BASE = (process.env.AIO_E2E_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const TENANT_A = "82b1109c-cfac-407b-a722-b80c1255732e";
const TENANT_B = "190b78ac-28ee-45b1-ad9c-35b6dd90af59";
const RUN_ID = `DIS19-V2-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
const CONTRACT = Object.freeze({ api_version: "v1", contract_version: "DIS-19-v1", version_policy: "DIS19-VERSION-POLICY-v1", frozen_at: "2026-09-06", endpoint_count: 11 });
const RATE = Object.freeze({ policy: "DIS19-RL-POLICY-v1", minute: 60, burst: 12, inflight: 4 });
const SLO = Object.freeze({ availability_pct_min: 99.5, error_rate_pct_max: 1.0, p95_ms_max: 1500, sample_floor: 10, contract: "PRC-W1-OPS-SLO-v1" });

function assert(v, m) { if (!v) throw new Error(m); }
function pctl(values, p) { const xs = [...values].sort((a,b)=>a-b); return xs[Math.max(0,Math.min(xs.length-1,Math.ceil((p/100)*xs.length)-1))]; }
const sleep = (ms) => new Promise((resolve)=>setTimeout(resolve,ms));

async function identity(browser, slot) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:120000});
  const email=`aio-dis19-v2-${slot.toLowerCase()}-${Date.now()}-${crypto.randomBytes(5).toString("hex")}@example.test`;
  const password=`D19v2!${crypto.randomBytes(18).toString("base64url")}a1`;
  const auth=await page.evaluate(async({email,password,slot})=>{
    const signup=await fetch("/api/auth/sign-up/email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:`AIO DIS19 V2 ${slot}`,email,password})});
    if(!signup.ok)return{ok:false,step:"signup",status:signup.status,text:(await signup.text()).slice(0,240)};
    const tokenRes=await fetch("/api/auth/token",{headers:{accept:"application/json"}}); const tokenText=await tokenRes.text(); let token=null;
    try{token=JSON.parse(tokenText)?.token||null}catch{}
    if(!token){const session=await fetch("/api/auth/get-session",{headers:{accept:"application/json"}});token=session.headers.get("set-auth-jwt")}
    if(!token)return{ok:false,step:"token",status:tokenRes.status};
    const payload=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
    return{ok:true,token,subject:payload.sub||null};
  },{email,password,slot});
  assert(auth.ok&&auth.subject,`AUTH_${slot}_FAILED ${JSON.stringify(auth)}`);
  const bind=await page.evaluate(async({token,slot})=>{const r=await fetch("/api/a2/preview_test_bind_tenant",{method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},body:JSON.stringify({p_slot:slot}),cache:"no-store"});return{ok:r.ok,status:r.status,text:(await r.text()).slice(0,300)}},{token:auth.token,slot});
  assert(bind.ok,`TENANT_BIND_${slot}_FAILED ${JSON.stringify(bind)}`);
  return{context,page,auth,tenantId:slot==="A"?TENANT_A:TENANT_B};
}

async function call(identity,method,path,payload=null){
  return identity.page.evaluate(async({token,method,path,payload})=>{
    const t=performance.now();
    const r=await fetch(path,{method,headers:{authorization:`Bearer ${token}`,accept:"application/json",...(payload==null?{}:{"content-type":"application/json"})},body:payload==null?undefined:JSON.stringify(payload),cache:"no-store"});
    const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}
    const keys=["x-aio-api-version","x-aio-contract-version","x-aio-version-policy","x-aio-rate-limit-policy","x-aio-rate-limit-state","x-aio-rate-limit-bounded","x-aio-rate-limit-policy-approved","x-aio-rate-limit-mode","x-ratelimit-limit","x-aio-rate-limit-burst-limit","x-aio-rate-limit-max-inflight","x-aio-rate-limit-no-per-endpoint-multiplication","x-aio-rate-limit-release"];
    return{ok:r.ok,status:r.status,data,latency_ms:Number((performance.now()-t).toFixed(2)),headers:Object.fromEntries(keys.map(k=>[k,r.headers.get(k)]))};
  },{token:identity.auth.token,method,path,payload});
}

function assertContract(result,name){
  assert(result.ok,`${name}_HTTP_${result.status} ${JSON.stringify(result.data).slice(0,800)}`);
  assert(result.headers["x-aio-api-version"]===CONTRACT.api_version,`${name}_API_VERSION`);
  assert(result.headers["x-aio-contract-version"]===CONTRACT.contract_version,`${name}_CONTRACT_VERSION`);
  assert(result.headers["x-aio-version-policy"]===CONTRACT.version_policy,`${name}_VERSION_POLICY`);
  assert(result.data?.contract_frozen_at===CONTRACT.frozen_at,`${name}_FROZEN_AT`);
  assert(result.data?.version_policy?.no_silent_contract_rewrite===true,`${name}_NO_SILENT_CONTRACT_REWRITE`);
  assert(result.headers["x-aio-rate-limit-policy"]===RATE.policy,`${name}_RATE_POLICY`);
  assert(result.headers["x-aio-rate-limit-state"]==="APPROVED_SHARED_ENFORCED",`${name}_RATE_STATE`);
  assert(result.headers["x-aio-rate-limit-bounded"]==="true",`${name}_RATE_BOUNDED`);
  assert(result.headers["x-aio-rate-limit-policy-approved"]==="true",`${name}_RATE_APPROVED`);
  assert(result.headers["x-aio-rate-limit-mode"]==="shared-neon-rpc",`${name}_RATE_MODE`);
  assert(result.headers["x-ratelimit-limit"]===String(RATE.minute),`${name}_MINUTE_LIMIT`);
  assert(result.headers["x-aio-rate-limit-burst-limit"]===String(RATE.burst),`${name}_BURST_LIMIT`);
  assert(result.headers["x-aio-rate-limit-max-inflight"]===String(RATE.inflight),`${name}_INFLIGHT_LIMIT`);
  assert(result.headers["x-aio-rate-limit-no-per-endpoint-multiplication"]==="true",`${name}_AGGREGATE_POLICY`);
  assert(["RELEASED","LEASE_TTL_FALLBACK"].includes(result.headers["x-aio-rate-limit-release"]),`${name}_LEASE_STATE`);
}

async function rlsProof(A,B){
  const key=`dis19-v2-rls-${RUN_ID}`;
  const rpc=(identity,resource,payload)=>identity.page.evaluate(async({token,resource,payload})=>{const r=await fetch(`/api/a2/${resource}`,{method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},body:JSON.stringify(payload),cache:"no-store"});const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}return{ok:r.ok,status:r.status,data}},{token:identity.auth.token,resource,payload});
  const own=await rpc(A,"cockpit_profile_put",{p_tenant_id:TENANT_A,p_profile_key:key,p_payload:{run_id:RUN_ID},p_expected_version:null});assert(own.ok,`RLS_OWN_FAILED ${JSON.stringify(own)}`);
  const aReadB=await rpc(A,"cockpit_profile_get",{p_tenant_id:TENANT_B,p_profile_key:key});const bReadA=await rpc(B,"cockpit_profile_get",{p_tenant_id:TENANT_A,p_profile_key:key});
  const deniedOrEmpty=(x)=>(!x.ok&&[401,403,409].includes(x.status))||(x.ok&&Array.isArray(x.data)&&x.data.length===0);
  assert(deniedOrEmpty(aReadB),`RLS_A_READ_B_NOT_BLOCKED ${JSON.stringify(aReadB)}`);assert(deniedOrEmpty(bReadA),`RLS_B_READ_A_NOT_BLOCKED ${JSON.stringify(bReadA)}`);
  return{own:own.status,a_read_b:aReadB.status,b_read_a:bReadA.status};
}

async function main(){
  const browser=await chromium.launch({headless:true});let A,B;
  try{
    A=await identity(browser,"A");B=await identity(browser,"B");assert(A.auth.subject!==B.auth.subject,"DISTINCT_SUBJECTS_REQUIRED");
    const unauth=await A.page.evaluate(async()=>{const r=await fetch("/v1/decision/readiness?firm_id=PF-0060&program_id=PROG-FYFX-2STEPPRO-20260901",{cache:"no-store"});let data=null;try{data=await r.json()}catch{}return{status:r.status,data}});assert(unauth.status===401&&unauth.data?.status==="AUTH_REQUIRED",`AUTH_FAIL_CLOSED ${JSON.stringify(unauth)}`);
    const rls=await rlsProof(A,B);
    const tests=[
      ["decision_readiness",A,"GET","/v1/decision/readiness?firm_id=PF-0060&program_id=PROG-FYFX-2STEPPRO-20260901",null],
      ["rule_dna",A,"GET","/v1/rule-dna?firm_id=PF-0007&program_id=PROG-ATLAS-ACCESS-1STEP-20260902",null],
      ["compatibility",A,"POST","/v1/compatibility",{firm_id:"PF-0007",program_id:"PROG-ATLAS-ACCESS-1STEP-20260902",trader_profile:{strategy:"intraday"}}],
      ["scenario",A,"POST","/v1/scenario",{trader_profile:{market:"ALL",strategy:"intraday"},preferences:{readiness_policy:"STRICT",priority:"BALANCED"}}],
      ["portfolio",A,"POST","/v1/portfolio",{selected_firm_ids:["PF-0007","PF-0009"]}],
      ["passport",A,"POST","/v1/passport",{firm_id:"PF-0060",program_id:"PROG-FYFX-2STEPPRO-20260901",profile:{strategy:"intraday",program_id:"PROG-FYFX-2STEPPRO-20260901",run_id:RUN_ID}}],
      ["explain_ranking",B,"GET","/v1/explain-ranking?firm_id=PF-0078",null],
      ["changes",B,"GET","/v1/changes?firm_id=PF-0078&since=2026-09-01",null],
      ["digital_twin",B,"GET","/v1/digital-twin?firm_id=PF-0007",null],
      ["unknowns",B,"GET","/v1/unknowns?firm_id=PF-0007",null],
      ["research_queue",B,"GET","/v1/research-queue?scope=ALL",null]
    ];
    assert(tests.length===CONTRACT.endpoint_count,"FROZEN_ENDPOINT_COUNT_CHANGED");
    const results={};for(const[name,who,method,path,payload]of tests){const result=await call(who,method,path,payload);assertContract(result,name.toUpperCase());results[name]=result}
    const readiness=results.decision_readiness.data;assert(readiness.gate_basis?.strict?.distance_to_strict===0,"STRICT_D0_NOT_PRESERVED");assert(readiness.gate_basis?.strict?.current_evidence_gate==="PASS","CURRENT_EVIDENCE_NOT_PASS");assert(readiness.freshness?.availability_s0_hours===24,"AVAILABILITY_S0_CHANGED");assert(readiness.provenance?.sources?.length>=2,"READINESS_PROVENANCE_MISSING");
    const dna=results.rule_dna.data;assert(dna.provenance?.sheet==="Rule DNA"&&String(dna.dna_hash||"").length===64,"RULE_DNA_BINDING_FAILED");
    assert(results.compatibility.data.evidence?.no_inference_from_absence===true,"COMPATIBILITY_ABSENCE_GUARD");
    const scenario=results.scenario.data;assert(scenario.readiness?.hard_gate_preserved===true,"SCENARIO_HARD_GATE");assert(scenario.readiness?.baseline_rank_order_preserved===true,"SCENARIO_BASELINE_ORDER");assert(scenario.readiness?.no_silent_reranking===true,"SCENARIO_NO_SILENT_RERANK");
    assert(results.portfolio.data.no_risk_reduction_guarantee===true,"PORTFOLIO_RISK_GUARD");
    const ranking=results.explain_ranking.data;assert(ranking.explanation?.no_silent_reranking===true&&ranking.explanation?.baseline_rank_preserved===true,"RANKING_GUARD");assert(ranking.provenance?.sheet==="Materialized_Rankings","RANKING_PROVENANCE");
    assert(results.changes.data.provenance?.traceable_only===true,"CHANGES_TRACEABILITY");
    const passport=results.passport.data;assert(passport.persistence==="REMOTE_APPEND_ONLY","PASSPORT_NOT_APPEND_ONLY");assert(passport.tenant_id===TENANT_A&&passport.subject_id===A.auth.subject,"PASSPORT_TENANT_SUBJECT_BINDING");
    const mutation=await A.page.evaluate(async({token})=>{const r=await fetch("/api/a2/passport_append",{method:"PATCH",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},body:"{}"});return r.status},{token:A.auth.token});assert(mutation>=400,"PASSPORT_MUTATION_NOT_BLOCKED");
    assert(results.digital_twin.data.version?.unknown_explicit===true,"TWIN_UNKNOWN_EXPLICIT");assert(results.unknowns.data.epistemic_rule==="UNKNOWN_IS_NOT_NEGATIVE"&&results.unknowns.data.unknown_is_negative===false,"UNKNOWN_NEGATIVE_GUARD");assert(results.research_queue.data.stop_rules_preserved===true&&results.research_queue.data.saturation_preserved===true,"QUEUE_STOP_RULES");
    await sleep(10500);
    const readOnly=["/v1/decision/readiness?firm_id=PF-0060&program_id=PROG-FYFX-2STEPPRO-20260901","/v1/rule-dna?firm_id=PF-0007&program_id=PROG-ATLAS-ACCESS-1STEP-20260902","/v1/explain-ranking?firm_id=PF-0078","/v1/changes?firm_id=PF-0078&since=2026-09-01","/v1/digital-twin?firm_id=PF-0007","/v1/unknowns?firm_id=PF-0007","/v1/research-queue?scope=ALL"];
    const sloRows=[];for(let i=0;i<SLO.sample_floor;i++){const r=await call(A,"GET",readOnly[i%readOnly.length],null);assert(r.ok,`SLO_SAMPLE_${i+1}_FAILED_${r.status}`);sloRows.push(r)}
    const functional=Object.values(results);const measured=[...functional,...sloRows];const availability=(measured.filter(x=>x.ok).length/measured.length)*100;const errorRate=100-availability;const latencies=measured.map(x=>x.latency_ms).filter(Number.isFinite);const p95=pctl(latencies,95);const sloPass=availability>=SLO.availability_pct_min&&errorRate<=SLO.error_rate_pct_max&&p95<=SLO.p95_ms_max;
    const output={status:sloPass?"DIS19_EXTERNAL_DECISION_API_E2E_V2_PASS":"DIS19_EXTERNAL_DECISION_API_E2E_V2_HOLD",run_id:RUN_ID,endpoint_gate:{pass:functional.length===11,count:functional.length},auth:{distinct_subjects:true,unauth_fail_closed:true},tenant_isolation_rls:{pass:true,diagnostics:rls},provenance_gate:true,version_policy_gate:true,availability_s0_and_strict_gate:true,unknown_not_negative_gate:true,no_silent_reranking_gate:true,passport_append_only_gate:true,rate_limit_policy_headers_gate:true,slo_gate:{pass:sloPass,contract:SLO.contract,availability_pct:Number(availability.toFixed(3)),error_rate_pct:Number(errorRate.toFixed(3)),p95_ms:p95,max_ms:Math.max(...latencies),sample_floor:SLO.sample_floor},dis20:"UNCHANGED",a3:"NOT_STARTED",control_plane_promoted:false};
    console.log(JSON.stringify(output));if(!sloPass)process.exitCode=2;
  }finally{await A?.context?.close().catch(()=>{});await B?.context?.close().catch(()=>{});await browser.close()}
}
main().catch(error=>{console.error(JSON.stringify({status:"DIS19_EXTERNAL_DECISION_API_E2E_V2_FAIL",reason:String(error?.message||error),run_id:RUN_ID,dis20:"UNCHANGED",a3:"NOT_STARTED",control_plane_promoted:false}));process.exit(1)});
