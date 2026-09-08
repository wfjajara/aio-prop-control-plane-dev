import { buildPqbAnswer } from "../../../../lib/pqb-answer-surface";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function publicHeaders(){return {"cache-control":"no-store, no-cache, must-revalidate, proxy-revalidate","access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type"};}
async function canonicalManifest(origin){
  const res=await fetch(`${origin}/api/prop-web/manifest`,{cache:"no-store",headers:{"x-aio-answer-surface":"pqb-v2"}});
  const text=await res.text();
  let data; try{data=JSON.parse(text);}catch{data={status:"STATUS_UNAVAILABLE",reason:"MANIFEST_INVALID_JSON"};}
  if(!res.ok) return {...data,status:data?.status||"STATUS_UNAVAILABLE"};
  return data;
}
async function execute(request,input){
  const started=performance.now();
  const origin=new URL(request.url).origin;
  const manifest=await canonicalManifest(origin);
  const answer=buildPqbAnswer(input,manifest);
  const latency=Number((performance.now()-started).toFixed(2));
  const body={...answer,latency_ms:latency};
  const status=answer.http_status||((answer.status==="ANSWER_READY")?200:503);
  console.log("PQB_V2_ANSWER_SURFACE",JSON.stringify({benchmark_question_id:answer.benchmark_question_id,status:answer.status,readiness:answer.readiness,latency_ms:latency,manifest_status:manifest?.status}));
  return Response.json(body,{status,headers:publicHeaders()});
}
export async function GET(request){const u=new URL(request.url); return execute(request,u.searchParams.get("q")||u.searchParams.get("case")||"");}
export async function POST(request){let b={};try{b=await request.json();}catch{} return execute(request,b.query||b.question||b.benchmark_question_id||b.pilot_case_id||"");}
export async function OPTIONS(){return new Response(null,{status:204,headers:publicHeaders()});}
