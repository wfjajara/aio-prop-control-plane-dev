# AIO Research Architecture — Maestro AIO + Hermes + Tiny Workers v1

Status: Draft / Preview-only
Branch: `tiny-workers-mvp-v1`
PR: #9

## 1. Visão geral

A arquitetura atual da pesquisa AIO preserva uma única autoridade central de coordenação e decisão.

- **Jarvis** atua como interface inteligente, interpretação e síntese final.
- **Nexus** concentra contexto, conhecimento e memória operacional.
- **Maestro AIO** é a autoridade central de orquestração: classifica a missão, identifica blockers, calcula prioridade e define a rota da pesquisa.
- **Hermes AIO** é o Execution & Operations Agent: recebe a missão autorizada pelo Maestro AIO e coordena sua execução.
- **Tiny Workers** executam microtarefas específicas, curtas e descartáveis.
- **Agentes especializados** assumem missões maiores, multi-step ou de análise profunda.
- **Evidence Package + Validation & Reconciliation** preservam rastreabilidade, estados epistemológicos e contradições.
- **Gates Canônicos** controlam promoção de estado e readiness.

Princípio constitucional:

> Parallelize work, not authority.

## 2. Fluxo principal

```text
Usuário
  ↓
Jarvis
  ↓
Maestro AIO ↔ Nexus / Camada de Conhecimento
  ↓
Detecta blockers / gaps
  ↓
Hermes AIO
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
        Maestro AIO — decisão
                 ↓
        Jarvis Answer Layer
                 ↓
              Usuário
                 ↓
       writeback governado
                 ↓
Nexus / Base Oficial / PAER / Prop Web / memória
```

## 3. Papéis canônicos

### Jarvis

Responsabilidades:
- interpreta a intenção do usuário;
- consulta contexto e memória;
- aciona o fluxo de pesquisa quando evidência ou decisão adicional é necessária;
- recebe a decisão consolidada;
- sintetiza a resposta final;
- expõe blockers, incertezas, next evidence e next best action.

Jarvis **não substitui o Maestro AIO nem os Gates Canônicos**.

### Nexus / Camada de Conhecimento

Contém:
- Base Oficial;
- PAER;
- Prop Web;
- histórico e memória operacional;
- Evidence Registry;
- telemetria e traces.

Regra:

> Consultar primeiro o que já existe antes de pesquisar externamente.

### Maestro AIO

**Nome canônico da autoridade central anteriormente descrita genericamente como AIO Orchestrator / AIO Master Orchestrator.**

Responsabilidades:
- classifica a missão;
- identifica blockers, gaps e unknowns;
- calcula eligibility distance;
- estima information gain;
- define prioridade;
- escolhe a rota de pesquisa;
- decide se a missão deve usar Tiny Workers, agentes especializados ou ambos;
- define budgets, limites de fan-out e política de retries;
- recebe os resultados consolidados pelo Hermes;
- retesta Gates Canônicos;
- consolida a decisão final;
- determina next best action.

O Maestro AIO é a **torre de controle e autoridade central** do fluxo.

### Hermes AIO

**Execution & Operations Agent.**

Responsabilidades:
- recebe do Maestro AIO apenas missões autorizadas;
- transforma o plano em execução operacional;
- aciona os executores corretos;
- distribui trabalho entre Tiny Workers e agentes especializados;
- coordena handoffs e dependências;
- controla retries dentro do budget autorizado;
- acompanha telemetria, status e readback;
- coleta resultados de execução;
- devolve o pacote operacional ao Maestro AIO.

Hermes **executa; não redefine estratégia, não enfraquece gates e não promove estados canônicos por conta própria**.

## 4. Tiny Workers

Tiny Workers são microexecutores de escopo estreito, curta duração e saída estruturada.

### MVP atual

1. Legal Entity
2. Primary Authority
3. Jurisdiction Access
4. Program Availability
5. Rule Extractor
6. Payment IN
7. Payout OUT
8. Evidence Validator

### Regras

- uma tarefa clara por worker;
- least context / least privilege / least lifetime;
- fail-closed;
- evidence binding obrigatório;
- telemetria por execução;
- não inferir permissão pela ausência de proibição;
- não aprovar Gates Canônicos;
- não promover `READY_NOW`;
- encerrar após cumprir ou falhar explicitamente sua missão.

## 5. Agentes especializados

Usados quando a missão exige escopo maior, pesquisa multi-step, reconciliação ampla ou análise profunda.

Agentes atuais de referência:
- Primary Identity / Identity Agent;
- Legal Resolution Agent;
- Rules & Charges Agent;
- Evidence Validation Agent.

Princípio:

> Tiny Workers resolvem trabalho granular. Agentes aprofundam missões. Hermes coordena a execução. Maestro AIO continua sendo a autoridade.

## 6. Evidence Package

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
- telemetria de execução;
- vínculo com mission / worker run / agent run quando aplicável.

## 7. Validation & Reconciliation

Responsabilidades:
- verificar qualidade das evidências;
- validar evidence binding;
- identificar contradições;
- resolver conflitos quando permitido pelas evidências;
- medir freshness;
- preservar unknowns;
- atribuir e manter estado epistemológico.

Estados:
- `CONFIRMED`
- `SUPPORTED`
- `PARTIAL`
- `CONFLICTED`
- `UNKNOWN`
- `STALE`

Regra:

> Ausência de evidência nunca é convertida automaticamente em fato.

## 8. Gates Canônicos

Os gates permanecem fora de Tiny Workers, agentes e Hermes.

Principais gates:
- Strict Gate;
- Availability Gate;
- Answer Readiness;
- Decision Readiness;
- READY_NOW / Production Readiness quando aplicável.

Boundary canônico:

```text
Tiny Workers / Agentes
        ↓
      Hermes
        ↓
Evidence Package
        ↓
Validation & Reconciliation
        ↓
Gates Canônicos
        ↓
Maestro AIO
```

Nunca:

```text
Tiny Worker / Agente / Hermes
            ↓
        READY_NOW
```

Nenhum executor promove gate diretamente.

## 9. Regra de roteamento atual

```text
Pergunta
→ Jarvis
→ consultar Nexus
→ Maestro AIO identifica blocker
→ calcula eligibility distance + information gain
→ define menor rota suficiente
→ Hermes recebe missão autorizada
→ Tiny Worker se tarefa estreita
→ agente especializado se missão ampla
→ Hermes consolida execução
→ Evidence Package
→ Validation & Reconciliation
→ Gates Canônicos
→ Maestro AIO retesta e decide
→ Jarvis explica e entrega
```

## 10. Writeback governado

Após validação e decisão, mudanças materiais podem retornar para:
- Base Oficial;
- PAER;
- Prop Web;
- Nexus / memória;
- histórico;
- Trace Log;
- telemetria.

Fluxo conceitual:

```text
Evidence + Gates + decisão
          ↓
   writeback governado
          ↓
Nexus / Base Oficial / PAER / Prop Web / memória
```

Writes seguem a governança canônica, preservam versão/proveniência e não são feitos por simples inferência.

## 11. Resumo de responsabilidades

```text
Jarvis
= interface + interpretação + síntese

Nexus
= conhecimento + memória + contexto

Maestro AIO
= autoridade + prioridade + roteamento + decisão

Hermes AIO
= execução operacional + handoffs + retries + readback

Tiny Workers
= microtarefas

Agentes especializados
= missões amplas / multi-step

Evidence Layer
= rastreabilidade + estado epistemológico

Gates Canônicos
= controle de promoção
```

## 12. Regra constitucional

Tiny Workers podem descobrir fatos, resolver blockers e recomendar next evidence. Agentes podem executar pesquisa mais ampla. Hermes pode coordenar e executar a missão autorizada. Nenhum deles substitui a autoridade do Maestro AIO ou dos Gates Canônicos.

**Parallelize work, not authority.**

Em linguagem operacional:

> Hermes executa. Tiny Workers aceleram microtarefas. Agentes aprofundam missões. Gates validam. Maestro AIO decide. Jarvis explica.
