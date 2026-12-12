# Environment baseline — aio-prop-control-plane-dev

Fonte unica de ambiente deste repo. O `.env.example` aponta para ca; o README
resume. Variaveis que vivem so no Vercel/GitHub **nao** ganham valor aqui.

## Variaveis do app (server)

| Variavel | Onde vive | Obrigatoria | Efeito |
|---|---|---:|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Vercel env | sim p/ sync-status | Identidade Google; sem ela (ou sem a chave) `sync-status` retorna 503 fail-closed |
| `GOOGLE_PRIVATE_KEY` | Vercel secret env | sim p/ sync-status | Chave da service account (Viewer na Base Oficial); normalizada em runtime. Nunca no client HTML |
| `AIO_PROP_BASE_SHEET_ID` | Vercel env | nao | Planilha base do sync-status. Hoje tem default hardcoded no codigo (transitorio; remover na Fase 1) |
| `AIO_PROP_TRACE_SHEET` | Vercel env | nao | Aba de trace (default atual: `Execution_Trace_Log`) |
| `NEON_DATA_API_URL` | Vercel env | nao (transitorio) | Base da Data API; hoje com default preview hardcoded nas rotas a2/a2-session/status — Fase 1 torna obrigatoria |
| `NEON_AUTH_BASE_URL` | Vercel env | nao (transitorio) | Base do Neon Auth; override adicionado 2026-12-12 com fallback preview — Fase 1 torna fail-fast |
| `NEON_AUTH_JWKS_URL` | Vercel env | nao | JWKS do auth gerenciado; default hardcoded atual em `a2/status` |

## Variaveis de scripts/workflows (nao sao runtime do app)

| Variavel | Onde | Efeito |
|---|---|---|
| `AIO_E2E_BASE_URL` | workflow/script env | Base dos scripts e2e browser (`scripts/*.mjs`) |
| `EXPECTED_SHA`, `PROD_URL` | internos do workflow PRC Wave1 | Polling do canary em producao; nao definir em `.env` |

## Variaveis de plataforma (auto-injetadas)

`VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `VERCEL_DEPLOYMENT_ID` — lidas no
codigo quando presentes; nunca definir manualmente em `.env`.

## Arquivos locais

- `.env` — local, **gitignored** (o verify falha se rastreado); so p/ dev local.
- `.env.example` — apenas nomes/comentarios, sem valores.
