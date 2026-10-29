import { headers } from "next/headers";
import { GET as runWave2AuthClosure } from "./api/wave2-auth-closure/route";
import { GET as runPqbAnswer } from "./api/prop-web/pqb-answer/route";

export const dynamic = "force-dynamic";

async function currentOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "https";
  return host ? `${proto}://${host}` : null;
}

async function loadPqbAnswer(q) {
  const origin = await currentOrigin();
  if (!origin) return { status:"ANSWER_HOLD", readiness:"PARTIAL", answer_text:"Origin indisponível; resposta bloqueada em fail-closed.", epistemic_claims:[], provenance_refs:[], blocker:"ORIGIN_UNAVAILABLE", next_evidence:"Revalidar o Preview runtime." };
  try {
    // Call the API handler in-process. Server-side HTTP self-fetches can be
    // intercepted by Vercel Deployment Protection and return an auth page.
    const request = new Request(`${origin}/api/prop-web/pqb-answer?q=${encodeURIComponent(q)}`, { method:"GET", headers:{"x-aio-prop-web-render":"pqb-v2"} });
    const res = await runPqbAnswer(request);
    const data = await res.json();
    return { ...data, _http_ok:res.ok, _http_status:res.status };
  } catch (error) {
    return { status:"ANSWER_HOLD", readiness:"PARTIAL", answer_text:"A resposta não pôde ser materializada; nenhuma recomendação foi emitida.", epistemic_claims:[], provenance_refs:[], blocker:"ANSWER_SURFACE_FETCH_FAILED", next_evidence:"Reexecutar o handler server-side e validar o Canonical Manifest.", _error:String(error?.message||error) };
  }
}

function EpistemicBadge({label}) {
  const names = { CONFIRMED:"Fato confirmado", SUPPORTED:"Insight suportado", HYPOTHESIS:"Hipótese", UNKNOWN:"Desconhecido" };
  return <strong>{names[label] || label}</strong>;
}

function PqbAnswerSurface({answer}) {
  const claims = Array.isArray(answer.epistemic_claims) ? answer.epistemic_claims : [];
  const refs = Array.isArray(answer.provenance_refs) ? answer.provenance_refs : [];
  const bound = answer.evidence_drawer_binding === "BOUND" && answer.epistemic_binding === "BOUND";
  return (
    <main data-pqb-answer={answer.benchmark_question_id || "UNKNOWN"} data-evidence-drawer={bound?"bound":"unbound"} data-epistemic-binding={bound?"bound":"unbound"} style={{fontFamily:"system-ui",padding:32,maxWidth:980,margin:"0 auto"}}>
      <p style={{fontSize:13}}>AIO Prop · DIS-17 Ask AIO / Explain My Ranking · Preview</p>
      <h1 style={{marginBottom:8}}>{answer.question || "PQB Answer Surface"}</h1>
      <p><strong>Readiness:</strong> {answer.readiness} · <strong>Intent:</strong> {answer.intent}</p>
      <section aria-label="Resposta" style={{padding:"16px 0"}}><p style={{fontSize:18,lineHeight:1.55}}>{answer.answer_text}</p></section>
      {answer.blocker ? <section data-blocker="present" style={{borderTop:"1px solid #ddd",paddingTop:16}}><h2>Blocker</h2><p>{answer.blocker}</p></section> : <span data-blocker="absent" hidden />}
      {answer.next_evidence ? <section data-next-evidence="present"><h2>Próxima evidência</h2><p>{answer.next_evidence}</p></section> : <span data-next-evidence="absent" hidden />}
      <section aria-label="Camadas epistêmicas" style={{borderTop:"1px solid #ddd",paddingTop:16}}>
        <h2>Camadas epistêmicas</h2>
        {claims.map((c,i)=><article key={`${c.label}-${i}`} data-epistemic-label={c.label} style={{marginBottom:14}}><EpistemicBadge label={c.label}/><p>{c.text}</p><small>Proveniência: {(c.provenance_refs||[]).join(" · ")}</small></article>)}
      </section>
      <details data-evidence-drawer="bound" open style={{borderTop:"1px solid #ddd",paddingTop:16}}>
        <summary><strong>Evidence Drawer</strong></summary>
        <p>Claims vinculadas a referências canônicas; UNKNOWN não é convertido em evidência negativa.</p>
        <ul>{refs.map((r,i)=><li id={`evidence-${i}`} key={`${r}-${i}`}>{r}</li>)}</ul>
        <p><strong>Decision Readiness guard:</strong> {answer?.decision_readiness_guard?.status || "HOLD"}</p>
      </details>
      <footer style={{marginTop:24,fontSize:12}}>Manifest: {answer?.canonical_manifest?.manifest_id || "unavailable"} · Generated: {answer.generated_at || "n/a"}</footer>
    </main>
  );
}

export default async function Home({ searchParams }) {
  const params = await searchParams;
  if (params?.wave2 === "auth-closure") {
    const response = await runWave2AuthClosure();
    const text = await response.text();
    return <main style={{fontFamily:"ui-monospace,monospace",padding:24,maxWidth:1100,whiteSpace:"pre-wrap",wordBreak:"break-word"}}><h1>AIO Prop — Wave 2 Auth Closure</h1><pre>{text}</pre></main>;
  }
  if (params?.pqb) {
    const answer = await loadPqbAnswer(params.pqb);
    return <PqbAnswerSurface answer={answer}/>;
  }
  return (
    <main style={{fontFamily:"system-ui",padding:32,maxWidth:900}}>
      <h1>AIO Prop Control Plane</h1>
      <p>Development control plane. Runtime health: <code>/api/health/live</code>.</p>
      <p>AIO Prop live synchronization: <code>/api/sync-status?build=&lt;build-id&gt;</code>.</p>
      <p>PQB-v2 Answer Surface (Preview): <code>/?pqb=PQB-Q001</code> · API: <code>/api/prop-web/pqb-answer?q=PQB-Q001</code>.</p>
    </main>
  );
}
