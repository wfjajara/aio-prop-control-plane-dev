# aio-prop-control-plane-dev

Control Plane de desenvolvimento do **AIO Prop**: BFF Next.js 15 (App Router,
JavaScript) que faz proxy para Neon Auth / Neon Data API e consulta a Base
Oficial (Google Sheets) para o estado de sincronizacao. Ver
[`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) para
componentes, opcoes de arquitetura avaliadas e plano em fases.

## Quickstart

**Pre-requisito:** Node.js 24 (pinado em `.nvmrc`; CI usa o mesmo pin).

```bash
npm ci            # instala a partir do lockfile
npm run dev       # desenvolvimento em http://localhost:3000
npm test          # smoke tests (node --test tests/smoke.test.mjs)
npm run verify    # gate local: estrutura + guards + smoke tests
npm run build     # build de producao (passo separado no CI)
npm start         # serve o build
```

O GitHub Actions hospedado executa em `main` (runs observadas em 2026-12-13
com sucesso e failure — ver `docs/operations/verification.md`); o gate local
acima roda igual ao CI. Nao reporte "CI verde" sem run observada no commit.
Em clone novo, auth/a2 sobem pelos defaults transitórios de preview
— defina as variaveis reais (abaixo) antes de qualquer uso serio.

## Layout

| Diretorio | Papel |
|---|---|
| `app/` | Rotas Next (paginas + API routes). `auth-bridge` e o unico client component. |
| `public/` | Clientes JS publicos consumidos pelo HTML do AIO Prop (bridge/auth e a2). |
| `scripts/` | Diagnosticos/e2e browser (criam usuarios reais — ver limites). |
| `tests/` | Smoke gate (`smoke.test.mjs`). |
| `docs/` | Indice em [`docs/README.md`](docs/README.md); operacao em `docs/operations/`. |
| `.aiox-core/`, `.claude/`, `.agents/`, ... | Runtime AIOX vendorizado pelo installer; nao editar a mao (ver [`docs/operations/aiox-runtime.md`](docs/operations/aiox-runtime.md)). |

## Endpoints (inventario)

| Rota | Tipo | Resumo |
|---|---|---|
| `GET /api/health/live` | publico | Liveness estatico (`ok`). Nao prova dependencias. |
| `GET /api/sync-status` (query `?build=<id>`) | server | Estado SYNCED/STALE/... da Base Oficial (secao abaixo). |
| `GET /api/ops/canary` | publico | SLO sintetico auto-referente + SHA do deploy. |
| `GET /api/a2/status` | server | Probe da Data API + JWKS. |
| `/api/a2/[resource]` | server proxy | Bearer do chamador -> Neon Data API (CORS `*`). |
| `/api/a2-session/[resource]` | server proxy | Cookie de sessao -> JWT injetado + check de tenant quando `p_tenant_id` vem no body. |
| `/api/auth/[...path]` | server proxy | Passthrough para o Neon Auth (metodo/path livres). |
| `/auth-bridge` | pagina client | Login + protocolo `postMessage` para o popup do AIO Prop (aprovacao manual de origem). |
| ~~`/api/wave2-auth-closure`~~ | **removido (404)** | Scaffold de wave que criava usuarios reais via GET publico; removido em 2026-12-12 (Fase 0). Diagnostico equivalente: `scripts/wave2-browser-e2e.mjs`. |

## Live Base Sync

`GET /api/sync-status` (query `?build=<AIO_PROP_BUILD_ID>`) compara a revisao mais
recente da `Execution_Trace_Log` com o readback canonico do build informado e
retorna `SYNCED`, `UPDATE_PENDING`, `STALE` ou `STATUS_UNAVAILABLE`.

O contrato e fail-closed: erro de autenticacao, credencial ausente, falha
Google ou timestamp invalido nunca retorna verde (sem credenciais Google:
`503`).

### Variaveis de ambiente (Vercel)

Obrigatorias para o sync-status: `GOOGLE_SERVICE_ACCOUNT_EMAIL`,
`GOOGLE_PRIVATE_KEY` (service account com **Viewer** na Base Oficial; nenhum
segredo exposto ao HTML). Opcionais: `AIO_PROP_BASE_SHEET_ID`,
`AIO_PROP_TRACE_SHEET`, `NEON_DATA_API_URL`, `NEON_AUTH_BASE_URL`,
`NEON_AUTH_JWKS_URL`. Fonte unica: [`docs/operations/env-baseline.md`](docs/operations/env-baseline.md).

## Limites honestos

- Defaults de preview (Neon Auth/Data API/JWKS e sheet id) ainda estao no
  codigo como transicao; a Fase 1 torna a configuracao fail-fast via env.
- Os scripts `scripts/wave2-*.mjs` e o workflow PRC Wave1 executam signups
  reais (em preview CI local; em producao via workflow de push) sem cleanup.
  Nao rode como "teste rapido".
- Sem TypeScript/lint configurados; os testes atuais sao smoke de estrutura
  (comportamentais sao a Fase 2).

## Documentacao

- [Docs index](docs/README.md) · [Backlog](docs/operations/backlog.md) ·
  [Verification](docs/operations/verification.md) ·
  [Env baseline](docs/operations/env-baseline.md)
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) ·
  [Security (reporte)](SECURITY.md)
