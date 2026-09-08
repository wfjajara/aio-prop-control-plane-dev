# AIO Cloud Responsibility Map v1

Status: Draft / Preview-only
Branch: `tiny-workers-mvp-v1`
PR: #9

## 1. Objetivo

Mapear, componente por componente, onde a arquitetura AIO executa hoje e qual o grau de externalização para infraestrutura cloud.

Estados usados:
- `CHATGPT_ONLY` — depende da sessão conversacional / ferramentas do ChatGPT.
- `HYBRID` — parte da responsabilidade existe no ChatGPT e parte já existe como software/runtime externo.
- `CLOUD_RUNTIME` — existe código executável externo, versionado e implantável, independente da sessão de chat.
- `NOT_MIGRATED` — função arquitetural definida, mas ainda sem runtime externo próprio suficiente para assumir essa responsabilidade.

Princípio constitucional:

> Parallelize work, not authority.

## 2. Mapa atual

| Componente | Estado atual | Onde roda hoje | Responsabilidade efetiva atual | Observação |
|---|---|---|---|---|
| Usuário | EXTERNAL | ChatGPT / interfaces futuras | Origina perguntas e comandos | Fora da infraestrutura AIO |
| Jarvis | CHATGPT_ONLY | ChatGPT | Interface inteligente, interpretação, síntese, explicação e supervisão | Ainda não possui runtime próprio fora do ChatGPT |
| Nexus | HYBRID | ChatGPT + Base Oficial/PAER/Prop Web/arquivos/conectores | Conhecimento, contexto, memória e evidências | Os dados existem fora do chat, mas a camada Nexus como serviço unificado ainda não existe |
| Maestro AIO | HYBRID | ChatGPT + código de roteamento limitado no repositório | Prioridade, blocker-first routing, budgets, decisão e coordenação | O comportamento completo ainda depende do ChatGPT; há primitives de mission/orchestration no runtime Tiny Workers |
| Hermes AIO | NOT_MIGRATED | Arquitetura/documentação | Execution & Operations Agent: handoffs, dependências, retries, readback, mission closure | Papel definido, mas ainda não existe como serviço/runtime separado e persistente |
| Tiny Workers | CLOUD_RUNTIME | Next.js/Vercel + GitHub CI | Microexecução determinística, live-source retrieval, evidence binding, telemetry, fail-closed | É a parte mais claramente externalizada hoje |
| Specialist Agents | CHATGPT_ONLY | ChatGPT / tool calls | Missões maiores, multi-step, investigação e reconciliação | Ainda não há runtime persistente multi-agent próprio no cloud |
| Worker Registry | CLOUD_RUNTIME | Código no repositório + deployment | Define workers, contracts, capabilities e policy | Já é software versionado; lifecycle operacional completo ainda é limitado |
| Live Source Registry | CLOUD_RUNTIME | Código no repositório + deployment | Allowlist, Authority-A profiles, source markers, source policy | Já validado em cohorts single-firm e multi-firm |
| Mission Controller | CLOUD_RUNTIME | `/api/tiny-workers/mission` + runtime server-side | Recebe mission envelope, seleciona workers permitidos e fecha trace | Atua apenas no escopo Tiny Workers atual |
| Evidence Package | HYBRID | Runtime Tiny Workers + ChatGPT | Geração de claims, evidence, provenance, timestamps, unknowns e next evidence | Geração estruturada existe no cloud; consolidação sistêmica ampla ainda é híbrida |
| Validation & Reconciliation | HYBRID | Tiny Worker Evidence Validator + ChatGPT | Validação, contradição, freshness e estados epistemológicos | Parte automatizada; reconciliação ampla ainda depende do ChatGPT |
| Gates Canônicos | HYBRID | Código fail-closed + lógica/decisão fora do runtime Tiny Workers | Strict, Availability, Answer Readiness, Decision Readiness, READY_NOW/Production | Tiny Workers só emitem `NOT_EVALUATED`/`promotion_permitted=false`; autoridade completa ainda não migrou |
| Jarvis Answer Layer | CHATGPT_ONLY | ChatGPT | Resposta final ao usuário com explicação, blockers e next best action | Não externalizada |
| Telemetry de missão/worker | CLOUD_RUNTIME | Runtime Tiny Workers + GitHub Actions logs | latency, source calls, retries, evidence yield, gate bypass, traces | Já mensurável fora da sessão |
| Performance Benchmarking | CLOUD_RUNTIME | GitHub Actions CI | Smoke, structural pilot, live-source pilot, frozen cohort, multi-firm cohort, build gate | Executável e repetível no CI |
| GitHub CI/CD | CLOUD_RUNTIME | GitHub Actions | Acceptance gates, build e regressão | Não é Vercel; é a camada CI/CD |
| Vercel Runtime | CLOUD_RUNTIME | Projeto Next.js `aio-prop-control-plane-dev` | Hospeda rotas server-side e preview deployments | Runtime cloud atual da aplicação |
| Base Oficial | HYBRID | Google Sheets / fontes persistentes + ChatGPT/connectors | Fonte operacional de dados | Ainda não está encapsulada como backend canônico único do AIO |
| PAER | HYBRID | Base/documentação + fluxos do sistema | Registro de evidência primária | Persistência existe, serviço unificado ainda não |
| Prop Web | HYBRID | Protótipo/web + backend parcial | Superfície de consumo e readback | Backend sync ainda em evolução |
| Persistent Mission Store | NOT_MIGRATED | — | Estado durável de missions, runs e closures | Necessário para operação independente do chat |
| Persistent Evidence Registry Service | NOT_MIGRATED | — | Registry central consultável por API | Hoje há registry/estrutura, mas não serviço persistente completo |
| Hermes Runtime | NOT_MIGRATED | — | Scheduler/dispatcher operacional de missões | Próxima peça crítica candidata |
| Maestro Decision Runtime | NOT_MIGRATED | — | Decisão central determinística/quantitativa fora do chat | Deve migrar somente após contracts/gates estarem suficientemente formalizados |

## 3. Divisão real de infraestrutura hoje

### ChatGPT
Responsável principalmente por:
- Jarvis;
- interpretação de intenção;
- síntese e explicação;
- missões multi-step ainda não externalizadas;
- parte da lógica de Maestro AIO;
- parte da validação e reconciliação ampla;
- interação com conectores e ferramentas.

### GitHub
Responsável por:
- source of truth do código;
- versionamento;
- PR #9 e branch `tiny-workers-mvp-v1`;
- CI de acceptance;
- smoke tests;
- structural pilot;
- live-source pilot;
- performance benchmark;
- frozen single-firm cohort;
- multi-firm live cohort;
- build gate.

### Vercel
Responsável por:
- runtime Next.js server-side;
- Preview Deployments;
- exposição das APIs Tiny Workers;
- execução de requests server-side;
- isolamento de runtime por deployment;
- logs/runtime observability disponíveis na plataforma.

Rotas Tiny Workers atuais:
- `/api/tiny-workers/status`
- `/api/tiny-workers/mission`
- `/api/tiny-workers/pilot`
- `/api/tiny-workers/live-source-pilot`

### Persistência externa / Base
Responsável por:
- Base Oficial;
- PAER;
- Prop Web e artefatos associados;
- histórico documental e evidencial.

A integração ainda não constitui um único backend persistente do Nexus.

## 4. Fluxo operacional atual

```text
Usuário
  ↓
Jarvis [CHATGPT_ONLY]
  ↓
Maestro AIO [HYBRID]
  ↔
Nexus [HYBRID]
  ↓
Hermes AIO [NOT_MIGRATED como runtime próprio]
  ↓
Tiny Workers [CLOUD_RUNTIME]
  ↓
Evidence Package [HYBRID]
  ↓
Validation & Reconciliation [HYBRID]
  ↓
Gates Canônicos [HYBRID]
  ↓
Maestro AIO — decisão [HYBRID]
  ↓
Jarvis Answer Layer [CHATGPT_ONLY]
```

## 5. O que já saiu de dentro do ChatGPT

Já existe fora da sessão conversacional:
- contratos de missão/worker;
- Worker Registry;
- Live Source Registry;
- mission execution para Tiny Workers;
- evidence binding;
- Authority-A source policy;
- retries limitados;
- source-call budgets;
- telemetry por execução;
- fail-closed enforcement;
- performance benchmarks repetíveis;
- CI acceptance gates;
- Next.js runtime e Preview Deployments.

## 6. O que ainda depende diretamente do ChatGPT

Ainda depende fortemente da sessão:
- Jarvis;
- entendimento semântico completo da pergunta;
- decomposição estratégica ampla da missão;
- coordenação plena do Maestro AIO;
- Hermes como executor operacional persistente;
- agentes especializados multi-step;
- reconciliação ampla cross-source;
- decisão final completa dos Gates Canônicos;
- Answer Layer.

## 7. Próxima migração recomendada

A próxima peça de maior ganho arquitetural é **Hermes Runtime + Persistent Mission Store**, não um segundo Orchestrator.

Motivos:
1. mantém o Maestro como autoridade única;
2. externaliza execução/handoffs sem mover prematuramente a decisão final;
3. permite missions duráveis fora da conversa;
4. cria retry/readback/closure independentes da sessão;
5. conecta naturalmente Tiny Workers e futuros Specialist Agents;
6. melhora observabilidade E2E.

Fluxo alvo da próxima etapa:

```text
Jarvis
  ↓
Maestro AIO
  ↓ mission contract
Hermes Runtime
  ↓
Mission Store
  ↓
Tiny Workers / Specialist Agents
  ↓
Evidence Package
  ↓
Validation
  ↓
Maestro + Gates
```

## 8. Critério de migração

Uma peça só deve ser promovida de `HYBRID` para `CLOUD_RUNTIME` quando tiver:
- contrato formal;
- input/output estruturado;
- trace completo;
- fail-closed;
- budgets e timeouts;
- observabilidade;
- testes repetíveis;
- nenhuma duplicação de autoridade;
- rollback claro;
- zero bypass de gates.

## 9. Estado executivo atual

A arquitetura não está mais em modo `ChatGPT-only`.

O estado correto é:

> **AIO Hybrid Runtime — conversational intelligence in ChatGPT + deterministic microexecution in cloud.**

A maior parte da inteligência de interface, planejamento amplo e decisão final ainda está no ChatGPT. A camada Tiny Workers, seus contratos, live-source execution, telemetry e acceptance benchmarks já existem como software executável externo e repetível.
