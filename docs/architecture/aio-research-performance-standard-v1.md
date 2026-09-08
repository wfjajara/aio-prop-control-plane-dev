# AIO Research Performance Standard v1

Status: Draft / Preview-only
Branch: `tiny-workers-mvp-v1`
PR: #9

## 1. Objetivo

Medir se a arquitetura Jarvis → Nexus ↔ Maestro AIO → Hermes AIO → Tiny Workers / Agentes → Evidence → Gates melhora a pesquisa sem enfraquecer qualidade, rastreabilidade ou governança.

A performance oficial não será medida apenas por velocidade. O objetivo é resolver mais blockers materiais com menos chamadas, menor custo e sem aumento de falso positivo ou bypass de gate.

## 2. KPI executivo principal

### RBE — Research Blocker Efficiency

`RBE = Resolved Material Blockers / (Research Cost × Time)`

Quanto maior, melhor.

## 3. KPIs complementares

### EYR — Evidence Yield Rate

`EYR = Valid Material Evidence / Source Calls`

### EUR — Eligibility Unlock Rate

`EUR = Missions Crossing a Decision Threshold / Total Missions`

### Blocker Resolution Rate

`BRR = Resolved Blockers / Initial Blockers`

### Source Efficiency

`SE = Resolved Blockers / Source Calls`

### Research Redundancy Rate

`RRR = Duplicate or Unnecessary Source Calls / Total Source Calls`

### Authority-A Yield

`AAY = Authority-A Evidence Items / Valid Evidence Items`

### Cost per Resolved Blocker

`CPRB = Total Research Cost / Resolved Material Blockers`

## 4. Telemetry Contract por missão

Campos mínimos:

- `mission_id`
- `started_at`
- `finished_at`
- `e2e_latency_ms`
- `initial_blockers`
- `resolved_blockers`
- `remaining_blockers`
- `workers_launched`
- `agents_launched`
- `source_calls`
- `retries`
- `timeouts`
- `evidence_found`
- `authority_a_evidence`
- `contradictions_found`
- `eligibility_distance_before`
- `eligibility_distance_after`
- `gate_state_before`
- `gate_state_after`
- `cost_units`
- `gate_bypass_count`
- `false_promotion_count`

## 5. Performance por camada

### Jarvis
- intent classification latency;
- correct routing rate;
- answer completeness;
- blocker / next-evidence disclosure quality.

### Maestro AIO
- blocker detection latency;
- correct executor selection rate;
- predicted vs realized information gain;
- unnecessary mission rate;
- avoidable agent escalation rate;
- prioritization quality.

### Hermes AIO
- mission scheduling delay;
- handoff latency;
- retry coordination latency;
- execution failure rate;
- orchestration overhead;
- unnecessary-worker cancellation rate.

`Hermes overhead = total mission latency - effective executor latency`

### Tiny Workers / Agentes
- success rate;
- median / p95 latency;
- evidence yield;
- Authority-A yield;
- blocker unlock rate;
- retry rate;
- timeout rate;
- cost per resolved blocker;
- false evidence rate.

### Evidence / Validation
- contradiction catch rate;
- freshness catch rate;
- unknown preservation rate;
- validation latency;
- provenance binding coverage.

### Gates
- false promotion rate;
- false rejection rate;
- gate evaluation latency;
- gate bypass count.

Regra constitucional de qualidade: `False Promotion Rate = 0` e `Gate Bypass Count = 0` para qualquer promoção material.

## 6. Benchmark A/B oficial

Comparar o mesmo conjunto congelado de missões em dois modos:

### CONTROL — broad / fluxo de referência

Pesquisa ampla que representa o comportamento anterior / broad scan.

### TREATMENT — arquitetura nova

`Jarvis → Nexus → Maestro AIO → Hermes AIO → Tiny Workers first → Agentes somente quando necessário → Evidence → Gates`

Comparar:

- E2E latency;
- source calls;
- total executor invocations;
- retries;
- timeouts;
- cost units;
- blocker resolution;
- evidence yield;
- Authority-A yield;
- eligibility distance reduction;
- gate outcome parity;
- research redundancy.

## 7. Acceptance Gate — Performance v1

O benchmark só pode emitir PASS se:

- `gate_bypass_count = 0`;
- `false_promotion_count = 0`;
- relevant blocker-resolution parity >= control;
- evidence binding = 100% para claims promovidas;
- fail-closed preservado para UNKNOWN / PARTIAL / CONFLICTED / STALE;
- source calls / mission não aumentarem materialmente;
- cost per resolved blocker não piorar materialmente;
- qualquer ganho de latência só for declarado com amostra live suficiente.

Metas iniciais desejadas, não substitutas dos gates:

- source-call reduction >= 30%;
- redundancy reduction >= 30%;
- RBE improvement >= 20%;
- EYR >= control;
- EUR >= control;
- Authority-A yield >= control.

## 8. Regra de interpretação

Não declarar "arquitetura mais rápida" com base em fixture estrutural. Latência só é performance válida quando observada em fonte real / execução real e com amostra suficiente.

## 9. Dashboard executivo recomendado

- E2E Research Latency
- Source Calls / Mission
- Cost / Resolved Blocker
- Blocker Resolution Rate
- Evidence Yield Rate
- Authority-A Yield
- Research Redundancy Rate
- Eligibility Unlock Rate
- Maestro Selection Accuracy
- Hermes Overhead
- Tiny Worker Success / p95
- Gate Bypass
- False Promotion

## 10. Princípio

**Mais blockers resolvidos, com menos trabalho, sem perder qualidade.**

**Parallelize work, not authority.**
