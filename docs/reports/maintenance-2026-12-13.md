# Manutencao completa — 2026-12-13

Alvo determinado por descoberta automatica (etapa 0 do prompt
`aiox-prompt-manutencao-completa`): sessao dentro do repo
`aio-prop-control-plane-dev`, portanto alvo unico — nenhum outro repo alterado
neste ciclo (copia do audit multi-repo preservada no playbook, ver abaixo).

## Inventario (baseline, antes das correcoes)

- Git: `main` sincronizada com `origin/main` (0/0), HEAD `c627834`; unico item
  nao rastreado: `docs/reports/repo-audit-2026-12-13.md` (audit multi-repo).
- `npm run verify`: ALL OK (gate local, Node v26 local; pin oficial 24).
- `npm run build`: EXIT 0 (Next 15.5.29, todas as rotas compilando).
- `npm audit --omit=dev` (raiz): 0 vulnerabilidades.
- GitHub: 0 PRs abertos, 0 issues abertas; 57 alertas Dependabot abertos
  (1 critical / 33 high / 20 medium / 3 low), todos em manifests vendorizados
  `.aiox-core` — nenhum na raiz. Repo publico (`gh api`: `private:false`).
- Sem TODO/FIXME em `app/`; `.env` nao rastreado; nenhum segredo commitado.

## Backlog priorizado e acoes aplicadas

| Sev | Pendencia | Evidencia | Acao aplicada | Status |
|---|---|---|---|---|
| P1 | Links mortos para relatorio interno removido em `bdbe7aa` | `docs/README.md:14`, `docs/operations/backlog.md:22` (arquivo inexistente) | Refs substituidas por nota historica + indice de `docs/security/`; `verify.mjs` valida links locais do indice | Feito |
| P1 | Narrativa CI/billing obsoleta em README/CHANGELOG/verification | Runs observadas `49066484292`/`49065576410` (success) e `49065848702`/`49065860971` (failure) vs texto "jobs not started" | Docs sincronizados com a baseline datada; failures nao investigados ficam como pendencia devops | Feito (docs) |
| P1 | `SECURITY.md` afirmava repo privado; repo e publico | `SECURITY.md:5` vs `gh api private:false` | Declaracao corrigida (canal privado formal segue pendencia CEO) | Feito (factual) |
| P1 | Sem headers de seguranca (`next.config.mjs` so tinha `poweredByHeader`) | `next.config.mjs:1-6` | HSTS, nosniff, Referrer-Policy, X-Frame-Options DENY, Permissions-Policy (CSP fora — exige staging, Fase 4) | Feito |
| P1 | Bridge postava estado de sessao para `'*'` pre-aprovacao | `app/auth-bridge/page.js:29-33` | `post()` retorna cedo sem origem aprovada; UI interna nao muda | Feito |
| P2 | Proxy auth montava path sem codificar segmentos nem rejeitar `.`/`..` | `app/api/auth/[...path]/route.js:18-20` | Rejeita `.`/`..` (400 `AUTH_PATH_REJECTED`) e codifica cada segmento | Feito |
| P2 | `reason` vazava mensagem de erro upstream aos clientes | 3 rotas proxy (`String(error?.message...)`) | Codigos estaveis (`UPSTREAM_UNAVAILABLE`/`FETCH_FAILED`/`AUTH_SERVICE_UNAVAILABLE`) | Feito |
| P1 | Audit multi-repo nao rastreado em arvore publica, materialmente errado para este repo (dizia faltar `.nvmrc`/CI) | `docs/reports/repo-audit-2026-12-13.md` (untracked) | Copia preservada no playbook; local removido e padrao ignorado via `.gitignore` | Feito |
| P0 cond. | Defaults preview hardcoded (auth/data/JWKS/sheet) como fallback silencioso | Rotas auth/a2/a2-session/sync-status; `ARCHITECTURE.md` Fase 1 | **Nao aplicado** — exige confirmacao de env na Vercel antes (CEO/ops); registrado no backlog | Aberto |
| P1 | CORS `*`, tenant-check condicional, canary publico, allowlist do proxy auth | Rotas `a2`, `a2-session`, `ops/canary`, `auth` | **Nao aplicado** — mudam contrato/produto; decisao CEO (Fases 1-3) | Aberto |
| P2 | Workflow PRC Wave1 cria signups reais em prod a cada push | `prc-wave1-browser-e2e.yml` push main | **Nao aplicado** — decisao CEO | Aberto |
| P2 | Alertas vendorizados `.aiox-core` (57) e branches remotas antigas | `gh api dependabot/alerts` | **Nao aplicado** — vendor congelado (L2); triagem 1-a-1 com CEO | Aberto |
| P2 | `engines.node >=20` vs pin 24; runs #12/#40 com failure sem root-cause | `package.json:13`; backlog 2026-12-13 | Mantidos como pendencia registrada (pre-condicoes externas) | Aberto |

## Validacao pos-correcao

- `npm run verify` e `npm test` apos o lote (saida no relatorio final do ciclo).
- `npm run build` baseline pre-lote: EXIT 0; reexecutado apos o lote.
- Scan: `.env` nao rastreado (guard do verify); grep de `String(error?.message`
  nas rotas proxy = 0 ocorrencias (guard no smoke test).

## Registro/sincronizacao deste ciclo

- Repo: este relatorio + backlog/verification/CHANGELOG atualizados.
- Playbook: copia do audit multi-repo preservada fora da arvore publica.
- GitHub/Notion/Dropbox: ver relatorio final do ciclo (links reais ou bloqueio
  declarado, sem sync afirmado sem evidencia).
