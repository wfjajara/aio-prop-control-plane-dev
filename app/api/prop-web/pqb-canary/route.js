import { CANARY_CASE_IDS, PARTIAL_CASE_IDS, RESEARCH_CASE_IDS, EPISTEMIC_LABELS } from "../../../../lib/pqb-answer-surface";

export const runtime="nodejs";
export const dynamic="force-dynamic";

const EXPECTED=Object.freeze({
"PQB-Q001":["PQP-001","READY_NOW","I001","DIRECT_CANONICAL"],"PQB-Q015":["PQP-002","READY_NOW","I001","DIRECT_CANONICAL"],"PQB-Q11A":["PQP-003","PARTIAL","I032","COMPOSITE_CANONICAL"],"PQB-Q039":["PQP-004","PARTIAL","I019","DIRECT_CANONICAL"],"PQB-Q043":["PQP-005","RESEARCH_REQUIRED","I018","DIRECT_CANONICAL"],"PQB-Q050":["PQP-006","PARTIAL","I022","COMPOSITE_CANONICAL"],"PQB-Q071":["PQP-007","PARTIAL","I018","DIRECT_CANONICAL"],"PQB-Q072":["PQP-008","PARTIAL","BENCHMARK_NATIVE","BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT"],"PQB-Q074":["PQP-009","READY_NOW","BENCHMARK_NATIVE","BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT"],"PQB-Q076":["PQP-010","READY_NOW","I032","COMPOSITE_CANONICAL"],"PQB-Q078":["PQP-011","RESEARCH_REQUIRED","I032","COMPOSITE_CANONICAL"],"PQB-Q092":["PQP-012","READY_NOW","BENCHMARK_NATIVE","BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT"],"PQB-Q093":["PQP-013","PARTIAL","I031","COMPOSITE_CANONICAL"],"PQB-Q094":["PQP-014","READY_NOW","I033","DIRECT_CANONICAL"],"PQB-Q098":["PQP-015","READY_NOW","BENCHMARK_NATIVE","BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT"]});

async function timedJson(url,cookie){const t=performance.now();try{const headers={"x-aio-pqb-canary":"v1"};if(cookie)headers.cookie=cookie;const r=await fetch(url,{cache:"no-store",headers});const text=await r.text();let data;try{data=JSON.parse(text);}catch{data={raw:text}};return {ok:r.ok,status:r.status,latency_ms:Number((performance.now()-t).toFixed(2)),data};}catch(e){return {ok:false,status:0,latency_ms:Number((performance.now()-t).toFixed(2)),data:{reason:String(e?.message||e)}};}}
async function timedHtml(url,cookie){const t=performance.now();try{const headers={"x-aio-pqb-canary":"v1"};if(cookie)headers.cookie=cookie;const r=await fetch(url,{cache:"no-store",headers});const text=await r.text();return {ok:r.ok,status:r.status,latency_ms:Number((performance.now()-t).toFixed(2)),text};}catch(e){return {ok:false,status:0,latency_ms:Number((performance.now()-t).toFixed(2)),text:String(e?.message||e)};}}
function pct(arr,p){if(!arr.length)return null;const s=[...arr].sort((a,b)=>a-b);const i=Math.min(s.length-1,Math.max(0,Math.ceil((p/100)*s.length)-1));return s[i];}
export async function GET(request){
  const origin=new URL(request.url).origin;
  // Forward the caller's same-origin session cookie so protected Preview
  // self-fetches exercise the app instead of the Vercel login interstitial.
  const cookie=request.headers.get("cookie")||"";
  const rows=[];
  for(const id of CANARY_CASE_IDS){
    const [expectedPilot,expectedReadiness,expectedIntent,expectedAlias]=EXPECTED[id];
    const api=await timedJson(`${origin}/api/prop-web/pqb-answer?q=${encodeURIComponent(id)}`,cookie);
    const page=await timedHtml(`${origin}/?pqb=${encodeURIComponent(id)}`,cookie);
    const a=api.data||{};
    const expectedPartial=PARTIAL_CASE_IDS.includes(id), expectedResearch=RESEARCH_CASE_IDS.includes(id);
    const routingOk=a.pilot_case_id===expectedPilot&&a.readiness===expectedReadiness&&a.intent===expectedIntent&&a.alias_class===expectedAlias;
    const claims=Array.isArray(a.epistemic_claims)?a.epistemic_claims:[];
    const provenanceOk=claims.length>0&&claims.every(c=>Array.isArray(c.provenance_refs)&&c.provenance_refs.length>0&&c.provenance_refs.every(x=>Array.isArray(a.provenance_refs)&&a.provenance_refs.includes(x)));
    const epistemicOk=claims.length>0&&claims.every(c=>EPISTEMIC_LABELS.includes(c.label));
    const blockerOk=(!expectedPartial&&!expectedResearch)||Boolean(a.blocker);
    const nextOk=(!expectedPartial&&!expectedResearch)||Boolean(a.next_evidence);
    const html=page.text||"";
    const renderOk=page.ok&&html.includes(`data-pqb-answer=\"${id}\"`)&&html.includes("data-evidence-drawer=\"bound\"")&&html.includes("data-epistemic-binding=\"bound\"");
    const htmlBlockerOk=(!expectedPartial&&!expectedResearch)||(html.includes("data-blocker=\"present\"")&&html.includes("data-next-evidence=\"present\""));
    const guardOk=a?.decision_readiness_guard?.status==="PASS"&&a?.decision_readiness_guard?.no_gate_bypass===true;
    const pass=api.ok&&a.status==="ANSWER_READY"&&routingOk&&provenanceOk&&epistemicOk&&blockerOk&&nextOk&&renderOk&&htmlBlockerOk&&guardOk;
    rows.push({case_id:id,expected_pilot_case_id:expectedPilot,observed_pilot_case_id:a.pilot_case_id||null,expected_readiness:expectedReadiness,observed_readiness:a.readiness||null,expected_intent:expectedIntent,observed_intent:a.intent||null,expected_alias_class:expectedAlias,observed_alias_class:a.alias_class||null,routing_expected_observed:routingOk?"PASS":"FAIL",api_status:api.status,api_latency_ms:api.latency_ms,render_status:page.status,render_latency_ms:page.latency_ms,e2e_latency_ms:page.latency_ms,provenance_binding:provenanceOk?"PASS":"FAIL",epistemic_binding:epistemicOk?"PASS":"FAIL",blocker_disclosure:blockerOk&&htmlBlockerOk?"PASS":"FAIL",next_evidence_disclosure:nextOk&&htmlBlockerOk?"PASS":"FAIL",zero_gate_bypass:guardOk?"PASS":"FAIL",result:pass?"PASS":"FAIL"});
  }
  const passCount=rows.filter(r=>r.result==="PASS").length;
  const routing=rows.filter(r=>r.routing_expected_observed==="PASS").length;
  const provenance=rows.filter(r=>r.provenance_binding==="PASS").length;
  const epistemic=rows.filter(r=>r.epistemic_binding==="PASS").length;
  const partialPass=rows.filter(r=>PARTIAL_CASE_IDS.includes(r.case_id)&&r.blocker_disclosure==="PASS"&&r.next_evidence_disclosure==="PASS").length;
  const researchPass=rows.filter(r=>RESEARCH_CASE_IDS.includes(r.case_id)&&r.blocker_disclosure==="PASS"&&r.next_evidence_disclosure==="PASS").length;
  const nextPass=rows.filter(r=>(PARTIAL_CASE_IDS.includes(r.case_id)||RESEARCH_CASE_IDS.includes(r.case_id))&&r.next_evidence_disclosure==="PASS").length;
  const gateBypass=rows.filter(r=>r.zero_gate_bypass!=="PASS").length;
  const lats=rows.map(r=>r.e2e_latency_ms).filter(Number.isFinite);
  const pass=passCount===15&&routing===15&&provenance===15&&epistemic===15&&partialPass===6&&researchPass===2&&nextPass===8&&gateBypass===0;
  const summary={status:pass?"PQB_V2_PRODUCTION_ANSWER_CANARY_PASS":"PQB_V2_PRODUCTION_ANSWER_CANARY_BLOCKED",environment:"PREVIEW_ONLY",production_promoted:false,cases:`${passCount}/15`,expected_observed_routing_alias:`${routing}/15`,provenance_binding:`${provenance}/15`,epistemic_binding:`${epistemic}/15`,partial_disclosure:`${partialPass}/6`,research_required_disclosure:`${researchPass}/2`,next_evidence_disclosure:`${nextPass}/8`,gate_bypass_count:gateBypass,e2e_render_latency_ms:{p50:pct(lats,50),p95:pct(lats,95),max:lats.length?Math.max(...lats):null},commit_sha:process.env.VERCEL_GIT_COMMIT_SHA||null,deployment_id:process.env.VERCEL_DEPLOYMENT_ID||null,checked_at:new Date().toISOString(),rows};
  console.log("PQB_V2_PRODUCTION_ANSWER_CANARY",JSON.stringify({...summary,rows:undefined}));
  return Response.json(summary,{status:pass?200:503,headers:{"cache-control":"no-store"}});
}
