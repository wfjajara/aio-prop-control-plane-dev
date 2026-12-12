# Architecture — aio-prop-control-plane-dev

Documento vivo de arquitetura. Decisoes datadas ficam em `docs/reports/`;
este arquivo descreve o estado atual e o plano adotado.

## O que o repo e

Um **BFF** (backend-for-frontend) Next.js 15 do AIO Prop: pagina de login
bridge + proxies server-side para Neon Auth e Neon Data API, mais o endpoint
de estado de sincronizacao com a Base Oficial (Google Sheets). O JWT de
sessao fica server-side (cookie); o cliente publico nunca recebe a chave
Google nem o segredo de assinatura.

## Componentes (codigo proprio, ~17 arquivos)

| Rota/arquivo | Tipo | Papel |
|---|---|---|
| `app/page.js` | Server (stub) | Home minima; aponta health/sync-status. |
| `app/layout.js` | Server | Metadata `noindex`, sem CSS global. |
| `app/auth-bridge/page.js` | **Client** (unico) | Login + protocolo popup `postMessage` com o HTML do AIO Prop; aprovacao manual de origem antes de fixar o destino. |
| `app/api/auth/[...path]/route.js` | Server proxy | Passthrough p/ Neon Auth (qualquer metodo/path, incl. sign-up). Override via `NEON_AUTH_BASE_URL` desde 2026-12-12 (fallback preview transitório). |
| `app/api/a2/[resource]/route.js` | Server proxy | Bearer do chamador -> Data API; CORS `*`; sem `session_context`. |
| `app/api/a2-session/[resource]/route.js` | Server proxy | Cookie -> sessao -> JWT injetado; check de tenant so quando `p_tenant_id` vem no body (GETs sem o campo dependem do RLS upstream). |
| `app/api/a2/status/route.js` | Server | Probe Data API + JWKS. |
| `app/api/sync-status/route.js` | Server | JWT Google manual (RSA) + derivacao SYNCED/STALE/...; fail-closed com 503 sem credenciais. |
| `app/api/health/live/route.js` | Server | `ok` estatico. |
| `app/api/ops/canary/route.js` | Server | SLO sintetico auto-referente (amostras via query) + commit SHA do deploy. |
| `public/*client*.js` | Cliente publico | Bridge de auth e cliente a2 consumidos pelo HTML do AIO Prop. |
| ~~`app/api/wave2-auth-closure/route.js`~~ | **removido** | Scaffold de wave: GET publico que criava usuarios/tenants reais. Removido na Fase 0; diagnostico equivalente permanece em `scripts/wave2-browser-e2e.mjs`. |
| `scripts/*.mjs` | Scripts CI/local | E2E de browser (Playwright nao declarado): signups reais em preview/prod conforme o workflow, sem cleanup. |

Nao ha `lib/`, `middleware` nem camada de servico: headers/allowlists vivem
copiadas por rota (drift visivel entre `a2` e `a2-session`).

## Opcoes avaliadas (raio-x 2026-12-12)

| Opcao | Resumo | Veredito |
|---|---|---|
| **1 — Fortalecer o monolito** | `lib/server` unico (config env fail-fast, Neon auth/data, helpers HTTP), proxies viram wrappers finos mantendo URLs publicas, logica pura exportada e testada, headers de seguranca. | **Adotada** (com a Opcao 2 como fase de CI). Risco minimo, contratos preservados. |
| 2 — Consolidar waves num gate CI unico | Um `verify.yml` + `scripts/e2e` com cleanup; aposentar workflows wave2. | Fase 3 da Opcao 1 (sozinha nao corrige config/proxies). |
| 3 — Servicos separados | auth-bff / data-proxy / sync separados. | Rejeitada hoje: desproporcional para ~17 arquivos; nova matriz CORS/secrets/deploy. Gatilhos p/ revisitar: 2o consumidor alem do HTML AIO Prop, Neon prod separado do preview, escalar sync isolado. |

## Plano adotado (fases test-guarded, reversiveis)

- **Fase 0 — Estancar (aplicada 2026-12-12):** removidos rota scaffold
  `wave2-auth-closure` + ramo `?wave2=` de `app/page.js` + triggers txt da
  raiz; guard no smoke test/verify garante o 404; `NEON_AUTH_BASE_URL` como
  override (fallback preview mantido ate confirmar o env da Vercel); gate
  local `npm run verify` + `ci.yml`; workflows endurecidos.
- **Fase 1 — Config unica fail-fast:** apos confirmar as env na Vercel,
  tornar `NEON_AUTH_BASE_URL`/`NEON_DATA_API_URL` obrigatorias (sem default de
  preview em codigo) e extrair `lib/server/config.js`. Rollback = recolocar o default.
- **Fase 2 — Nucleo compartilhado + testes comportamentais:** allowlists,
  `derive()` do sync-status, `percentile()` do canary e tenant-check em
  `lib/` com `fetch` injetado em `node:test` (401 sem bearer, 403 tenant
  alheio, fail-closed upstream); `a2`/`a2-session` viram wrappers finos.
- **Fase 3 — Gate CI unico:** aposentar os 3 workflows Wave2 dormentes apos
  a sombra verde do gate novo; e2e browser so manual/nightly contra preview
  com cleanup por prefixo de run; Playwright como devDependency pinada.
- **Fase 4 (opcional):** `checkJs`/TS so em `lib/server`, ESLint, security
  headers no `next.config`, clientes `public/` com baseUrl injetada.

## Invariantes a preservar

- JWT/sessao server-side; segredo Google nunca no HTML/cliente publico.
- Fail-closed: credencial ausente/manipulacao upstream nunca retorna verde
  (exceto o contrato LOCAL_ONLY do cliente a2, conhecido e documentado no backlog).
- URLs publicas congeladas (bridge, clientes `public/`, RPCs Neon) ate Fase 4.
- Nenhum endpoint de escrita/scaffold sem autenticacao em `app/api/`.
