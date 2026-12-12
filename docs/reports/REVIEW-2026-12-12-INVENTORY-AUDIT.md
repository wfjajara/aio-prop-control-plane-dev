# REVIEW-2026-12-12 — Inventario, auditoria multi-lente e revisao (aio-prop-control-plane-dev)

> Relatorio formal da rodada de 2026-12-12 (CEO: todos os repos passam pelo
> processo completo; pendencias autorizadas). Evidencia ponto-no-tempo:
> nao reescrever. Plano de arquitetura vivo: `../architecture/ARCHITECTURE.md`.
> Pendencias vivas: `../operations/backlog.md`.

## 1. Inventario

| Item | Evidencia |
|---|---|
| Versionados | 1.545 arquivos; produto proprio ~17 (`app/` 11, `scripts/` 3, `public/` 2, `tests/` 1); `.aiox-core` 1.191 + dirs de agentes ≈ 98% |
| Produto | BFF Next.js 15.5.25 (JS puro, App Router): proxies Neon Auth/Data API, sync-status Google Sheets, canary, auth-bridge client |
| Testes | 1 arquivo smoke (`tests/smoke.test.mjs`, 3 testes pre-rodada), so existencia de arquivos; **nenhum workflow rodava `npm test`** |
| Git | `main` unico default, 0/0 no inicio; HEAD `689f9f9`; repo PRIVATE; branch orfa `pqb-v2...` com 14 commits nao merged (PR #7 fechado sem merge) |
| Branches remotas | Nenhuma merged alem de `main` (conferido apos `fetch --prune`); ~9+ heads dependabot nao merged |
| CI | 4 workflows proprios: `prc-wave1` (PR/push main; em push = pos-deploy canary+e2e em producao), 3x `wave2-*` dormentes (branch `pc-wave2-frontend-cutover-v1` inexistente). API registra 16 workflows fantasmas de branches deletadas. Runs hospedados: 0 steps (billing) |
| PRs | 16 Dependabot abertos (#12 `next` 15.5.29 na raiz; #13-#29 vendor/health-dashboard) + drafts divergidos #10 (docs) e #11 (runner pin) |
| Segredos | `.env` local ignorado/nao versionado; historico limpo; `.env.example` generico com 18 chaves nao usadas pelo app |
| Deps/vulns | Raiz: **1 critical** (`next` 15.5.25; fix exige bump — PR #12); GitHub ~71 alertas abertos (38 do health-dashboard vendorizado) |

## 2. Auditoria (3 lentes independentes, read-only)

1. **Codigo/arquitetura** — CRITICA: rota scaffold publica
   `GET /api/wave2-auth-closure` criava usuarios/tenants reais no Neon Auth
   (unica trava `VERCEL_ENV!=preview`; aberta em local e qualquer preview).
   ALTA: backend preview hardcoded em 3 rotas + defaults duplicados de
   Data API/JWKS (promover preview→prod era edicao de codigo em N lugares);
   gate ilusorio (smoke so de existencia; e2e criam usuarios sem cleanup);
   `.env.example` de outro projeto; dois proxies a2/a2-session divergentes
   (tenant-check so com `p_tenant_id` no body). Positivo: JWT server-side,
   fail-closed consistente, zero TODO no codigo proprio.
2. **Git/CI/deps** — CRITICA externa: billing mata todo Actions hospedado;
   critical aberto em dependencia de producao com o fix parado na fila de
   16 PRs. ALTA: sem branch protection/secret scanning (plano free 403);
   gate de `main` pos-deploy. MEDIA: 3 workflows dormentes, 16 fantasmas,
   hardening ausente (sem `persist-credentials`/concurrency, `npm install`,
   Node 20x24), `.gitignore` sem credenciais/build.
3. **Estrutura/docs** — encoding limpo em bytes; repo funcional (0/0, testes
   passam) mas P0/P1 majoritariamente ausente (sem docs index, verification/
   env/aiox-runtime, CHANGELOG, LICENSE, editorconfig/nvmrc, verify);
   `.env.example` generico; triggers `wave2-*.txt` na raiz; backlog honesto
   sobre a ausencia do padrao.

## 3. Sugestoes de arquitetura da equipe (resumo)

Opcoes completas e plano em fases em `../architecture/ARCHITECTURE.md`:
**1 (adotada)** fortalecer o monolito Next (`lib/server` unico, config
fail-fast, testes comportamentais, URLs publicas congeladas); **2**
consolidar waves num gate CI unico (vira a Fase 3); **3** servicos separados
(rejeitada hoje por desproporcionalidade; gatilhos objetivos registrados).
Fase 0 aplicada nesta rodada; Fases 1-2 ficam planejadas e test-guarded no
backlog — nao sao pendencia esquecida, sao a proxima onda deliberada,
porque tornar a config fail-fast sem confirmar o env da Vercel trocaria um
risco conhecido por quebra de producao desconhecida.

## 4. Revisao — correcoes aplicadas nesta rodada (autorizadas pelo CEO)

| Sev. | Achado | Correcao |
|---|---|---|
| CRITICA | Endpoint scaffold destrutivo publico | Rota `app/api/wave2-auth-closure` removida + ramo `?wave2=` de `app/page.js` removido; guard no smoke/verify; `wave2-auth-e2e.yml` agora asserta 404. Diagnostico standalone preservado em `scripts/wave2-browser-e2e.mjs` |
| ALTA | Backend preview hardcoded nao-rotacionavel | `NEON_AUTH_BASE_URL` como override nas 2 rotas auth; fallback preview mantido transitoriamente (Fase 1 fail-fast apos confirmar env Vercel) |
| ALTA | `.env.example` de outro projeto | Reescrito com as 7 vars reais do app; fonte unica em `docs/operations/env-baseline.md` |
| ALTA | Sem gate executavel em `main` | `scripts/verify.mjs` (`npm run verify`) + novo `ci.yml` (verify+build em PR/push main, paths do produto) |
| MEDIA | Workflows sem hardening, Node divergente | Os 5 workflows: `permissions: contents: read`, `persist-credentials: false`, concurrency, `npm ci`, Node via `.nvmrc` (24), runner `ubuntu-24.04` |
| MEDIA | `.gitignore` latente | `.env.*` (+`!.env.example`), credenciais, `.next/`/`.vercel/`/`coverage/`/`test-results/`/`playwright-report/` |
| MEDIA | P0/P1 ausente | docs index + operations (verification/env/aiox-runtime), architecture, CHANGELOG, LICENSE proprietaria, `.editorconfig`, `.nvmrc`, `.gitattributes` |
| MEDIA | README incompleto | Reescrito: quickstart, layout, inventario de endpoints (incl. rota removida), limites honestos |
| BAIXA | Triggers txt na raiz | `wave2-auth-closure-trigger*.txt` removidos (nenhum workflow referencia os paths — grep); restauraveis via revert |
| Config | Flags legadas Docker/CodeRabbit | `core-config.yaml`: ambas `false` p/ este Windows (CEO) |

Nao tocado: logica das rotas alem do override de env e da remocao do
scaffold; vendor L1/L2 (exceto 2 flags L3); PRs Dependabot (triagem no
backlog — `npm audit fix` nao-breaking nao resolve o critical do `next`
fixado; exige o bump do PR #12); branch orfa `pqb-v2` (14 commits, decisao
pendente); workflows Wave2 dormentes (destino na Fase 3); nenhum segredo
lido/impresso.

## 5. Evidencia

- `npm run verify` → **ALL OK** (estrutura, guard Fase 0, encoding, `.env`
  nao rastreado, smoke **4/4 pass**).
- `npm run build` → OK; tabela de rotas **sem** `wave2-auth-closure`
  (404 por ausencia, nao por trava).
- YAML dos 5 workflows + `dependabot.yml` parseado OK.
- `git check-ignore`: `.env.production`, `.npmrc`, `credentials.json`,
  `secrets.json`, `id_rsa`, `.vercel/`, `coverage/`, `test-results/`,
  `playwright-report/` ignorados; `.env.example` rastreado.
- `npm audit` raiz: critical=1 (inalterado; fix = PR #12, triagem pendente).
- CI remota: **nao executada** — billing (jobs not started). Gate valido =
  local. Nao afirmar "CI verde".
- Branches: **nenhuma deletada** (nenhuma merged alem de `main`).
- Rotina diaria formalizada no playbook (commit proprio) + registro Notion
  `AIO All-Repos Sync`.

## 6. Pendencias (backlog vivo)

- **Externo/CEO:** billing GitHub (destrava CI + protection); triagem
  Dependabot (#12 `next` prioritario; drafts #10/#11; majors vendor so com
  CI); destino dos workflows Wave2 dormentes/fantasmas e da branch
  `pqb-v2` (14 commits); contrato LOCAL_ONLY do cliente a2; owners/chaves
  Google (Viewer) e estado da associacao JWKS do Neon (relevante ao fallback
  transitório da Fase 1).
- **Arquitetura (Fases 1-3):** config fail-fast apos confirmar env Vercel
  (incl. sheet id hardcoded); `lib/server` + testes comportamentais;
  aposentar waves apos sombra verde do gate; Playwright pinado.
