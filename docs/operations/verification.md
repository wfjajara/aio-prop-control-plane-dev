# Verification — aio-prop-control-plane-dev

## Comandos

```bash
npm test                  # smoke tests (node --test tests/smoke.test.mjs)
npm run verify            # gate completo: estrutura + guards + smoke tests
npm run build             # build Next (passo separado; nao faz parte do verify)
```

## O que o verify cobre

- Arquivos obrigatorios do padrao P1 existem.
- **Guard Fase 0:** rota scaffold `app/api/wave2-auth-closure` ausente e
  `app/page.js` sem referencia a ela (o endpoint criava usuarios reais via GET).
- Docs vivas sem mojibake de acento perdido (`?` literal — classe de defeito
  vista em repos irmaos em 2026-12-12).
- `.env` nao rastreado pelo git.
- `tests/smoke.test.mjs` passa (existencia de skeleton/manifesto + guard Fase 0).
  O CI (`.github/workflows/ci.yml`) roda o verify + `npm run build` em PR/push
  para `main`.

## O que o verify NAO cobre

- Comportamento das rotas (auth/a2/sync-status/canary): logica pura ainda nao
  exportada/testada — testes comportamentais sao a Fase 2 do plano de arquitetura.
- Browser e2e (`scripts/wave2-*.mjs`, workflow PRC Wave1): executam signups
  reais no Neon (preview local ou producao via workflow de push), sem cleanup.
  Sao gates de workflow especificos, nao o gate local padrao.
- Lado Neon/Vercel/Google (env real, JWKS, RLS) — estado externo, nao observavel do repo.
- CI remota: ~~bloqueada por billing da conta GitHub (jobs not started)~~ —
  **superado em 2026-12-13** pela baseline datada abaixo (l.42): o Actions
  hospedado executa, com runs de sucesso e de failure registrados.
  Gate valido segue o local; nao reportar "CI verde" sem run executada.

## Baseline registrada

- Pre-rodada (2026-12-12): smoke 3/3 via `node --test tests/smoke.test.mjs`
  (commit `fd37e6e`), Node local v26 (dev). Runtime oficial pinado: Node 24
  (`.nvmrc` + CI). Nenhum workflow rodava `npm test` antes desta rodada.
- Workflows Wave2 (`wave2-auth-diagnose`, `wave2-browser-e2e`, `wave2-auth-e2e`)
  disparam apenas na branch `pc-wave2-frontend-cutover-v1` (inexistente) ou por
  dispatch manual — dormentes em `main`; destino decidido na Fase 3.
- 2026-12-13 (organizacao repo-a-repo): CI remota executou runs em `main` (supera o registro de billing acima): success `49066484292` (PR #38, react 19.3.1) e `49065576410` (PR #32, actions); failure `49065848702` (PR #12) e `49065860971` (PR #40). Estado honesto: nem toda run esta verde — nao reportar "CI verde" sem run observada no commit. Gate local endurecido: required sem o workflow wave2 dormente e `ci.yml` sem filtro `paths:`.
