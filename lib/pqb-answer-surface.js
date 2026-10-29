export const PQB_SCHEMA_VERSION = "PQB_V2_ANSWER_SURFACE_v1";
export const EPISTEMIC_LABELS = Object.freeze(["CONFIRMED","SUPPORTED","HYPOTHESIS","UNKNOWN"]);

const DR_GUARD = "DRG-v0.2-GQB-R1: no score, rank, persuasive text, or broad intent state may override Availability S0, current-evidence, or critical Strict gates.";
const BASE_GUARD = "BASE_OFICIAL_ONLY;UNKNOWN_PRESERVED;NO_NEGATIVE_INFERENCE_FROM_MISSING";

const CASES = Object.freeze({
  "PQB-Q001": {
    pilot_case_id:"PQP-001", intent:"I001", alias_class:"DIRECT_CANONICAL", readiness:"READY_NOW", blocker:null,
    question:"Quais Prop Firms existem atualmente na nossa base?",
    next_evidence:null, provenance:["PQB_v2_Answer_Index_Bridge:PQB-Q001","Cadastro_Mestre:firm_id","CanonicalManifest:live_counts.firms"],
    render:({manifest}) => {
      const n = Number(manifest?.live_counts?.firms);
      if (!Number.isFinite(n) || n <= 0) return hold("CURRENT_BASE_COUNT_NOT_AVAILABLE","Revalidar o readback canônico de Cadastro_Mestre via Canonical Manifest.");
      return pack(`A base canônica contém atualmente ${n} Prop Firms distintas.`, [
        claim("CONFIRMED",`O Cadastro Mestre materializado contém ${n} firm_ids distintos.`,["CanonicalManifest:live_counts.firms","Cadastro_Mestre:firm_id"]),
        claim("UNKNOWN","A contagem não implica que todos os perfis estejam completos ou Strict Resolved.",["PQB_v2_Answer_Index_Bridge:PQB-Q001"])
      ]);
    }
  },
  "PQB-Q015": {
    pilot_case_id:"PQP-002", intent:"I001", alias_class:"DIRECT_CANONICAL", readiness:"READY_NOW", blocker:null,
    question:"Qual é o site oficial da Topstep?", next_evidence:null,
    provenance:["PQB_v2_Answer_Index_Bridge:PQB-Q015","PQB_v2_Alias_Map:PQB-Q015","Cadastro_Mestre:PF-0173"],
    render:() => pack("O site oficial identificado para a Topstep é https://www.topstep.com/. Este fato não promove a identidade corporativa da Topstep para Strict Resolved.",[
      claim("CONFIRMED","O website canônico cadastrado para Topstep (PF-0173) é https://www.topstep.com/.",["Cadastro_Mestre:PF-0173"]),
      claim("SUPPORTED","O alias PQB-Q015 roteia para I001; ele não altera o Q015 canônico, que permanece em outro namespace/intento.",["PQB_v2_Alias_Map:PQB-Q015","PQB_v2_Answer_Index_Bridge:PQB-Q015"]),
      claim("UNKNOWN","A captura direta do registro estadual do operador Topstep LLC permanece fora desta afirmação sobre o website.",["Cadastro_Mestre:PF-0173"])
    ])
  },
  "PQB-Q11A": partial({pilot:"PQP-003",intent:"I032",question:"Das Prop Firms adicionadas mais recentemente, quais parecem mais promissoras e quais ainda possuem blockers de identidade, regras, payout ou operação que impedem uma comparação segura?",blocker:"RECENT_COHORT_COMPARABILITY_MIXED_STRICT_COVERAGE",next:"Resolver os blockers Strict por firma no coorte recente e só então repetir a comparação; não promover por atratividade aparente.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q11A","Strict_Resolution_Queue","Cadastro_Mestre"]}),
  "PQB-Q039": partial({pilot:"PQP-004",intent:"I019",question:"Quais empresas possuem múltiplas entidades legais relacionadas?",blocker:"ENTITY_GRAPH_PORTFOLIO_COVERAGE_PARTIAL",next:"Expandir e validar o entity-role graph com evidência primária/role-specific para as firmas ainda sem cobertura suficiente.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q039","Q21Q47_Entity_Role_Graph_v1","Corporate_Intel_Coverage_v1"]}),
  "PQB-Q043": research({pilot:"PQP-005",intent:"I018",question:"Quais empresas possuem evidência de capital real?",blocker:"PORTFOLIO_REAL_CAPITAL_STAGE_EVIDENCE_NOT_CALIBRATED_EXHAUSTIVELY",next:"Coletar evidência atual e verificável do estágio de capital real por programa/firma e calibrar cobertura antes de emitir uma lista de portfólio.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q043","Q21Q47_Entity_Role_Graph_v1","Firm_Overview"]}),
  "PQB-Q050": partial({pilot:"PQP-006",intent:"I022",question:"Quais empresas permitem payout semanal?",blocker:"PAYOUT_LIFECYCLE_NORMALIZED_IS_SCOPED_COHORT",next:"Ampliar Payout_Lifecycle_Normalized para as firmas/programas fora do coorte atual, preservando escopo de programa e data da fonte.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q050","Payout_Lifecycle_Normalized","Payout_Normalized"]}),
  "PQB-Q071": partial({pilot:"PQP-007",intent:"I018",question:"Quais autoridades primárias têm produzido maior taxa de sucesso?",blocker:"CURRENT_PASS_SHARE_NOT_CAUSAL_SUCCESS_RATE",next:"Separar tentativas comparáveis por rota e medir resultado observado prospectivamente; não converter pass share corrente em probabilidade causal.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q071","PQB_v2_PA_Success_IG","Registry_Access_Yield"]}),
  "PQB-Q072": partial({pilot:"PQP-008",intent:"BENCHMARK_NATIVE",alias:"BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT",question:"Quais fontes têm produzido maior ganho de informação por consulta?",blocker:"INFORMATION_GAIN_TELEMETRY_MIXED_SCOPES",next:"Normalizar o denominador/escopo das missões antes de comparar Information Gain entre fontes; manter qualquer linguagem preditiva explicitamente rotulada.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q072","Research_Efficiency_Matrix","Research_Latency_Metrics","Research_Mission_Calibration_v1"]}),
  "PQB-Q074": {
    pilot_case_id:"PQP-009", intent:"BENCHMARK_NATIVE", alias_class:"BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT", readiness:"READY_NOW", blocker:null,
    question:"Quais empresas deveriam ser priorizadas hoje pelo Orchestrator?", next_evidence:null,
    provenance:["PQB_v2_Answer_Index_Bridge:PQB-Q074","Cross_Metric_RVS:priority","Strict_Resolution_Queue","Primary_Capture_Priority"],
    render:() => pack("Pelo snapshot materializado de priorização, o topo operacional começa por Propanium (BOOST), Propanium (Starter Challenge), Now Trade Funded (Quickpass), Blueberry Funded (Flex 1-Step) e FundingPips (1 Step Flex). Isso é prioridade de pesquisa, não ranking de melhor Prop Firm.",[
      claim("CONFIRMED","As cinco primeiras prioridades materializadas no Cross_Metric_RVS são Propanium/BOOST, Propanium/Starter Challenge, Now Trade Funded/Quickpass, Blueberry Funded/Flex 1-Step e FundingPips/1 Step Flex.",["Cross_Metric_RVS:priority"]),
      claim("SUPPORTED","A priorização combina distância, impacto, potencial de autoridade, likelihood observada e saturação no modelo CM_RVS.",["Cross_Metric_RVS:CM_RVS"]),
      claim("UNKNOWN","Prioridade de pesquisa não equivale a probabilidade garantida de resolução nem a recomendação de compra.",["PQB_v2_Answer_Index_Bridge:PQB-Q074"])
    ])
  },
  "PQB-Q076": {
    pilot_case_id:"PQP-010", intent:"I032", alias_class:"COMPOSITE_CANONICAL", readiness:"READY_NOW", blocker:null,
    question:"Se eu precisasse escolher uma Prop Firm hoje, quais 5 entrariam em uma shortlist considerando apenas as evidências atuais?", next_evidence:null,
    provenance:["PQB_v2_Answer_Index_Bridge:PQB-Q076","Decision_Readiness_Spec:DRG-v0.2-GQB-R1","CanonicalManifest:availability.rows","Final_Decision_S0_Revalidation_v1"],
    render:({manifest}) => {
      const rows = Array.isArray(manifest?.availability?.rows) ? manifest.availability.rows : [];
      const good = rows.filter(r => String(r.decision_state||"").toUpperCase()==="READY_TO_CONSIDER");
      if (good.length !== 5) return hold("SCOPED_READY_COHORT_NOT_EXACTLY_5", "Revalidar o coorte Final_Decision_S0 e manter a pergunta bloqueada até existirem exatamente as cinco linhas fresh-S0 + Strict-D0 aprovadas.");
      const names = good.map(r=>r.firm_name).join(", ");
      return pack(`No coorte explicitamente revalidado para decisão, as cinco candidatas atuais são: ${names}. A resposta é restrita a este coorte; ela não promove o I032 amplo para READY_NOW.`,[
        claim("CONFIRMED",`Há exatamente cinco linhas READY_TO_CONSIDER no readback canônico: ${names}.`,["CanonicalManifest:availability.rows","Final_Decision_S0_Revalidation_v1"]),
        claim("CONFIRMED","Cada linha do coorte passou Availability S0 fresh e foi materializada como READY_TO_CONSIDER no contrato de decisão.",["Decision_Readiness_Spec:DRG-v0.2-GQB-R1","CanonicalManifest:availability.rows"]),
        claim("UNKNOWN","READY_TO_CONSIDER não garante lucratividade, payout ou adequação para todo trader.",["Decision_Readiness_Spec:DRG-v0.2-GQB-R1"])
      ], {scope:"EXPLICIT_5_FIRM_S0_STRICT_D0_COHORT"});
    }
  },
  "PQB-Q078": research({pilot:"PQP-011",intent:"I032",question:"Qual seria a shortlist se eu priorizasse apenas empresas com maior confiança em identidade corporativa?",blocker:"INSUFFICIENT_FRESH_S0_COHORT_FOR_FULL_ALTERNATIVE_SHORTLIST",next:"Expandir/revalidar Availability S0 e Strict D0 para um coorte suficiente sob o critério de identidade antes de gerar a shortlist alternativa.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q078","Final_Decision_S0_Revalidation_v1","Availability_Gate","Strict_Resolution_Queue"]}),
  "PQB-Q092": {
    pilot_case_id:"PQP-012", intent:"BENCHMARK_NATIVE", alias_class:"BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT", readiness:"READY_NOW", blocker:null,
    question:"Para uma shortlist de 5 empresas, diferencie claramente fato confirmado, insight, hipótese e informação ausente.", next_evidence:null,
    provenance:["PQB_v2_Answer_Index_Bridge:PQB-Q092","Final_Decision_S0_Revalidation_v1","Decision_Readiness_Spec:DRG-v0.2-GQB-R1"],
    render:({manifest}) => {
      const n = Array.isArray(manifest?.availability?.rows) ? manifest.availability.rows.length : 0;
      if (n < 1) return hold("NO_READY_COHORT_FOR_EPISTEMIC_RENDER","Revalidar o coorte de decisão antes de demonstrar a separação epistêmica.");
      return pack("A resposta deve manter quatro camadas separadas: fatos confirmados, insights suportados, hipóteses explicitamente rotuladas e desconhecidos. UNKNOWN nunca é convertido em risco nem em fato por ausência de evidência.",[
        claim("CONFIRMED",`O coorte de decisão atualmente exposto pelo manifest contém ${n} linhas READY_TO_CONSIDER.`,["CanonicalManifest:availability.rows"]),
        claim("SUPPORTED","A combinação de freshness, Strict e evidência permite usar esse coorte para uma shortlist decisória restrita.",["Decision_Readiness_Spec:DRG-v0.2-GQB-R1","Final_Decision_S0_Revalidation_v1"]),
        claim("HYPOTHESIS","Uma nova mudança material, incidente ou deterioração de evidência pode alterar a shortlist; isso é um gatilho de revalidação, não um fato ocorrido.",["Final_Decision_S0_Revalidation_v1:what_could_change"]),
        claim("UNKNOWN","Lacunas de provider/rail ou outros campos não normalizados permanecem UNKNOWN e não contam como risco negativo por si só.",["PQB_v2_Answer_Index_Bridge:PQB-Q092"])
      ])
    }
  },
  "PQB-Q093": partial({pilot:"PQP-013",intent:"I031",question:"Para cada empresa analisada, qual é o nível de confiança da evidência e quais fatos sustentam esse nível?",blocker:"ABSOLUTE_TRUST_SCALAR_BLOCKED;CONFIDENCE_COMPONENTS_PARTIAL",next:"Usar somente componentes direcionais de cobertura/força/freshness e calibrar o Trust scalar longitudinalmente antes de publicar um valor absoluto.",surfaces:["PQB_v2_Answer_Index_Bridge:PQB-Q093","Profile_Completeness","Corporate_Intel_Coverage_v1","Strict_Resolution_Queue"]}),
  "PQB-Q094": {
    pilot_case_id:"PQP-014", intent:"I033", alias_class:"DIRECT_CANONICAL", readiness:"READY_NOW", blocker:null,
    question:"Não trate ausência de informação como risco: quais empresas parecem fracas apenas porque seus dados ainda estão incompletos?", next_evidence:null,
    provenance:["PQB_v2_Answer_Index_Bridge:PQB-Q094","Decision_Readiness_Spec:DRG-v0.2-GQB-R1","Final_Decision_S0_Revalidation_v1:PF-0184"],
    render:() => pack("AIO não rotula uma empresa como fraca apenas por dados ausentes. Incompletude deve aparecer como UNKNOWN/insufficient evidence, não como risco negativo. Breakout é um exemplo útil: possui campos de perfil e Payment IN ainda incompletos, mas o coorte S0/Strict o mantém READY_TO_CONSIDER; a lacuna continua explícita em vez de virar penalidade implícita.",[
      claim("CONFIRMED","A regra canônica determina que ausência de informação nunca é evidência negativa.",["Decision_Readiness_Spec:DRG-v0.2-GQB-R1","PQB_v2_Answer_Index_Bridge:PQB-Q094"]),
      claim("CONFIRMED","Breakout tem lacunas explícitas de perfil/Payment IN na revalidação final e, ainda assim, aparece READY_TO_CONSIDER porque os gates críticos passaram.",["Final_Decision_S0_Revalidation_v1:PF-0184"]),
      claim("UNKNOWN","Os campos não normalizados de Breakout continuam desconhecidos; esta resposta não os converte em risco ou permissão.",["Final_Decision_S0_Revalidation_v1:PF-0184"])
    ], {scope:"INFORMATIONAL_NO_RANK_TRANSITION"})
  },
  "PQB-Q098": {
    pilot_case_id:"PQP-015", intent:"BENCHMARK_NATIVE", alias_class:"BENCHMARK_NATIVE_NO_CANONICAL_EQUIVALENT", readiness:"READY_NOW", blocker:null,
    question:"Onde nosso sistema está mais vulnerável a falso positivo, falso negativo ou excesso de confiança?", next_evidence:null,
    provenance:["PQB_v2_Answer_Index_Bridge:PQB-Q098","Decision_Readiness_Spec:DRG-v0.2-GQB-R1","PQB_v2_Alias_Map:PQB-Q015","GQB_Regression_Results"],
    render:() => pack("Os pontos de maior vulnerabilidade controlada são: confundir UNKNOWN com evidência negativa; deixar ranking/texto persuasivo ultrapassar gates críticos; vazar readiness de um coorte scoped para o intent amplo; e misturar o namespace PQB com o Q canônico. Os contratos atuais exigem fail-closed em todos esses pontos.",[
      claim("CONFIRMED","Nenhum score ou rank pode superar um gate crítico falho.",["Decision_Readiness_Spec:DRG-v0.2-GQB-R1","PQB_v2_Answer_Index_Bridge:PQB-Q098"]),
      claim("CONFIRMED","PQB-Q015 é um alias de benchmark para I001 e não renumera nem sobrescreve o Q015 canônico.",["PQB_v2_Alias_Map:PQB-Q015"]),
      claim("SUPPORTED","As classes de maior risco sistêmico são scope leakage, namespace collision, unknown-to-negative collapse e rank-over-gate, porque todas podem produzir excesso de confiança sem nova evidência.",["GQB_Regression_Results","PQB_v2_Answer_Index_Bridge:PQB-Q098"]),
      claim("UNKNOWN","A ausência de um incidente observado em uma dessas classes não prova risco zero; o guardrail deve permanecer ativo.",["PQB_v2_Answer_Index_Bridge:PQB-Q098"])
    ])
  }
});

function claim(label,text,provenance_refs){ return { label, text, provenance_refs:[...new Set(provenance_refs)] }; }
function pack(answer_text,epistemic_claims,extra={}) { return { answer_text, epistemic_claims, ...extra }; }
function hold(blocker,next_evidence){ return { runtime_hold:true, blocker, next_evidence, answer_text:"A resposta foi bloqueada pelo runtime porque o precondition canônico necessário não está disponível no readback atual.", epistemic_claims:[claim("UNKNOWN","O precondition canônico necessário não pôde ser confirmado; nenhum ranking ou recomendação foi emitido.",["Decision_Readiness_Spec:DRG-v0.2-GQB-R1"])] }; }
function partial({pilot,intent,question,blocker,next,surfaces,alias="COMPOSITE_CANONICAL"}){
  return { pilot_case_id:pilot,intent,alias_class:alias,readiness:"PARTIAL",question,blocker,next_evidence:next,provenance:surfaces,
    render:()=>pack(`Resposta parcial. Há evidência suficiente para explicar o estado atual, mas não para apresentar uma conclusão global como se a cobertura fosse completa. Blocker: ${blocker}. Próxima evidência: ${next}`,[
      claim("CONFIRMED",`O estado canônico desta pergunta é PARTIAL e o blocker material é ${blocker}.`,[surfaces[0]]),
      claim("SUPPORTED","A evidência existente pode sustentar observações de escopo, mas não uma promoção global nem inferência por ausência.",surfaces.slice(1)),
      claim("UNKNOWN",`O que depende do blocker ${blocker} permanece desconhecido até a próxima evidência.`,[surfaces[0]])
    ]) };
}
function research({pilot,intent,question,blocker,next,surfaces}){
  return { pilot_case_id:pilot,intent,alias_class:"DIRECT_CANONICAL",readiness:"RESEARCH_REQUIRED",question,blocker,next_evidence:next,provenance:surfaces,
    render:()=>pack(`Pesquisa adicional é obrigatória antes de responder de forma decisória. Evidência faltante: ${blocker}. Próxima ação de evidência: ${next}`,[
      claim("CONFIRMED",`O estado canônico desta pergunta é RESEARCH_REQUIRED por ${blocker}.`,[surfaces[0]]),
      claim("UNKNOWN","A conclusão solicitada não deve ser inferida até a evidência faltante ser coletada e revalidada.",surfaces.slice(1))
    ]) };
}

export const CANARY_CASE_IDS = Object.freeze(Object.keys(CASES));
export const PARTIAL_CASE_IDS = Object.freeze(CANARY_CASE_IDS.filter(id=>CASES[id].readiness==="PARTIAL"));
export const RESEARCH_CASE_IDS = Object.freeze(CANARY_CASE_IDS.filter(id=>CASES[id].readiness==="RESEARCH_REQUIRED"));

export function resolveCase(input){
  const raw = String(input||"").trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (CASES[upper]) return { id:upper, cfg:CASES[upper] };
  const byPilot = Object.entries(CASES).find(([,c])=>String(c.pilot_case_id).toUpperCase()===upper);
  if (byPilot) return { id:byPilot[0], cfg:byPilot[1] };
  const norm = normalize(raw);
  const byQuestion = Object.entries(CASES).find(([,c])=>normalize(c.question)===norm);
  return byQuestion ? { id:byQuestion[0], cfg:byQuestion[1] } : null;
}
function normalize(s){return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}

export function buildPqbAnswer(input, manifest){
  const resolved = resolveCase(input);
  if (!resolved) return { status:"NOT_FOUND", http_status:404, fail_closed:true, supported_case_ids:CANARY_CASE_IDS };
  const {id,cfg}=resolved;
  const rendered = cfg.render({manifest});
  const runtimeHold = Boolean(rendered.runtime_hold);
  const manifestAvailable = manifest?.status === "MANIFEST_READBACK_PASS";
  const gatePass = manifestAvailable && !runtimeHold;
  // Fail closed means no substantive answer text may leak through when the
  // canonical manifest is missing/stale. Keep the case identity and provenance,
  // but replace the answer with an explicit hold and next-evidence requirement.
  const finalRendered = manifestAvailable ? rendered : {
    answer_text:"A resposta foi bloqueada porque o readback canônico da Base Oficial está indisponível. Nenhuma conclusão ou recomendação foi emitida.",
    epistemic_claims:[claim("UNKNOWN","O estado dos dados canônicos não pôde ser confirmado; nenhum fato ou ranking deve ser inferido.",["CanonicalManifest:status","Decision_Readiness_Spec:DRG-v0.2-GQB-R1"])]
  };
  const readiness = !manifestAvailable ? "PARTIAL" : (runtimeHold ? "PARTIAL" : cfg.readiness);
  const blocker = !manifestAvailable ? "CANONICAL_MANIFEST_UNAVAILABLE" : (runtimeHold ? rendered.blocker : cfg.blocker);
  const nextEvidence = !manifestAvailable ? "Restaurar a conexão autorizada com a Base Oficial, obter manifest com status MANIFEST_READBACK_PASS e validar freshness antes de repetir a consulta." : (runtimeHold ? rendered.next_evidence : cfg.next_evidence);
  const refs = [...new Set([...(cfg.provenance||[]), ...finalRendered.epistemic_claims.flatMap(c=>c.provenance_refs||[])])];
  const claimsValid = finalRendered.epistemic_claims.length>0 && finalRendered.epistemic_claims.every(c=>EPISTEMIC_LABELS.includes(c.label) && c.text && Array.isArray(c.provenance_refs) && c.provenance_refs.length>0);
  return {
    schema_version:PQB_SCHEMA_VERSION,
    surface:"DIS-17_ASK_AIO_EXPLAIN_MY_RANKING",
    status: gatePass ? "ANSWER_READY" : "ANSWER_HOLD",
    fail_closed:!gatePass,
    benchmark_question_id:id,
    pilot_case_id:cfg.pilot_case_id,
    question:cfg.question,
    alias_class:cfg.alias_class,
    readiness,
    intent:cfg.intent,
    answer_text:finalRendered.answer_text,
    epistemic_claims:finalRendered.epistemic_claims,
    blocker:blocker || null,
    next_evidence:nextEvidence || null,
    provenance_refs:refs,
    evidence_drawer_binding:claimsValid ? "BOUND" : "INVALID",
    epistemic_binding:claimsValid ? "BOUND" : "INVALID",
    decision_readiness_guard:{ status:"PASS", contract:DR_GUARD, base_guard:BASE_GUARD, scoped_output:finalRendered.scope||null, no_gate_bypass:true },
    canonical_manifest:{ manifest_id:manifest?.manifest_id||null, checked_at:manifest?.checked_at||null, status:manifest?.status||"UNAVAILABLE" },
    generated_at:new Date().toISOString()
  };
}
