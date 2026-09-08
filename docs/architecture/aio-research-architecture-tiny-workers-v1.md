# AIO Research Architecture — Tiny Workers v1

Status: Draft / Preview-only
Branch: `tiny-workers-mvp-v1`
PR: #9

## 1. Visão geral

A arquitetura atual da pesquisa AIO preserva uma única autoridade de coordenação e decisão. Jarvis atua como interface e camada de síntese; o Nexus concentra contexto e conhecimento; o AIO Orchestrator decide a rota da pesquisa; Tiny Workers executam microtarefas específicas; agentes especializados assumem missões maiores; evidências passam por validação, reconciliação e gates canônicos antes de qualquer promoção de estado.

Princípio constitucional:

> Parallelize work, not authority.

## 2. Fluxo principal

```text
Usuário
  ↓
Jarvis
  ↓
AIO Orchestrator ↔ Nexus / Camada de Conhecimento
  ↓
Detecta blockers / gaps
  ↓
┌───────────────────────────────┬───────────────────────────────┐
│ Tiny Workers                  │ Agentes especializados        │
│ microtarefas curtas           │ missões maiores e multi-step  │
└───────────────────────────────┴───────────────────────────────┘
                 ↓
         Evidence Package
                 ↓
      Validation & Reconciliation
                 ↓
          Gates Canônicos
     Strict / Availability /
 Answer Readiness / Decision Readiness
                 ↓
      AIO Orchestrator — decisão
                 ↓
        Jarvis Answer Layer
                 ↓
              Usuário
```

## 3. Papéis

### Jarvis
- interpreta a intenção do usuário;
- consulta contexto e memória;
- aciona o Orchestrator quando pesquisa ou decisão adicional é necessária;
- sintetiza a resposta final;
- expõe blockers, incertezas e next evidence.

### Nexus / Camada de Conhecimento
- Base Oficial;
- PAER;
- Prop Web;
- histórico e memória operacional;
- Evidence Registry;
- telemetria e traces.

Regra: consultar primeiro o que já existe antes de pesquisar externamente.

### AIO Orchestrator
- classifica a missão;
- identifica blockers;
- calcula distância, prioridade e information gain;
- decide se usa Tiny Workers, agentes ou ambos;
- controla budget, retries, fan-out e prioridade;
- recebe evidências;
- retesta gates;
- consolida a decisão final.

### Tiny Workers
Microexecutores de escopo estreito, curta duração e saída estruturada.

MVP atual:
1. Legal Entity
2. Primary Authority
3. Jurisdiction Access
4. Program Availability
5. Rule Extractor
6. Payment IN
7. Payout OUT
8. Evidence Validator

Regras:
- uma tarefa clara por worker;
- least context / least privilege / least lifetime;
- fail-closed;
- evidence binding obrigatório;
- não inferir permissão pela ausência de proibição;
- não aprovar gates;
- não promover `READY_NOW`.

### Agentes especializados
Usados quando a missão exige escopo maior, pesquisa multi-step ou reconciliação mais ampla.

Agentes atuais de referência:
- Primary Identity / Identity Agent;
- Legal Resolution Agent;
- Rules & Charges Agent;
- Evidence Validation Agent.

## 4. Evidence Package

Toda pesquisa retorna um pacote estruturado contendo:
- claims;
- fontes;
- timestamps;
- proveniência;
- autoridade da fonte;
- contradições;
- estado epistemológico;
- remaining unknowns;
- next evidence;
- telemetria de execução.

## 5. Estados epistemológicos

- `CONFIRMED`
- `SUPPORTED`
- `PARTIAL`
- `CONFLICTED`
- `UNKNOWN`
- `STALE`

Ausência de evidência nunca é convertida automaticamente em fato.

## 6. Gates canônicos

Os gates permanecem fora de Tiny Workers e agentes:
- Strict Gate;
- Availability Gate;
- Answer Readiness;
- Decision Readiness;
- READY_NOW / Production readiness quando aplicável.

Tiny Workers e agentes apenas produzem evidência e resolvem blockers. A autoridade de decisão continua no Orchestrator + Gates.

## 7. Regra de roteamento atual

```text
Pergunta
→ consultar Nexus
→ identificar blocker
→ estimar eligibility distance + information gain
→ escolher menor executor capaz
→ Tiny Worker quando a tarefa for estreita
→ agente especializado quando exigir missão ampla
→ consolidar evidência
→ validar / reconciliar
→ retestar gates
→ decisão do Orchestrator
→ resposta Jarvis
```

## 8. Writeback

Após validação, mudanças materiais podem retornar para:
- Base Oficial;
- PAER;
- Prop Web;
- memória / histórico;
- Trace Log e telemetria.

Writes seguem a governança canônica e não são feitos por inferência.

## 9. Regra constitucional

Tiny Workers podem descobrir fatos, resolver blockers e recomendar next evidence. Agentes podem executar pesquisa mais ampla. Nenhum deles substitui a autoridade do AIO Orchestrator ou dos gates canônicos.

**Parallelize work, not authority.**
