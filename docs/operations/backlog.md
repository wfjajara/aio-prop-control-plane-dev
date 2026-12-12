# Backlog operacional - aio-prop-control-plane-dev

Documento vivo de pendencias (padrao P1 do `aio-setup-playbook/aiox/repo-structure-standard.md`).
Criado pelo ciclo diario `repo-maintainer` em 2026-12-12 (correcao documental segura, sem mudanca de produto).

## Daily inspection 2026-12-12 (repo-maintainer)

- Inspected: branch `main` sync 0/0, working tree clean, sem stash/conflitos, `.env` nao rastreado, ultimo commit `fd37e6e` (smoke gate + `npm test` adicionados nesta data). (Snapshot da inspecao diaria; estado atual na secao de revisao multi-lente abaixo.)
- **MEDIA - estrutura P0/P1 ausente**: sem `docs/README.md`, `docs/operations/*` (alem deste arquivo), `CHANGELOG.md`, `LICENSE`, `.editorconfig`, `.nvmrc`, `scripts/verify.*`. Ha workflows proprios (wave2/PRC), o que nao substitui o gate `verify` padrao. Estruturacao em onda propria, com aprovacao do CEO.
- **BAIXA - artefatos na raiz**: `wave2-auth-closure-trigger.txt` e `wave2-auth-closure-trigger-2.txt` rastreados na raiz (notas de trigger manual de workflow/YJWKS). Sinalizados, **nao movidos/deletados** automaticamente; mover para `docs/` ou `scripts/` exige confirmar se algum workflow depende do path.
- **BAIXA - worktree auxiliar**: worktree `remora` (`wfjajara/remora`, fora deste diretorio) limpo, sem upstream local configurado. Apenas registrado; nenhuma acao tomada.
- **ALTA (externa, herdada)**: alertas Dependabot em manifests vendorizados (`.aiox-core/health-dashboard`) e em `next` — majors exigem upgrade validado, nao merge em lote.

## Pendente

- [x] **MEDIA** Onda de estruturacao P0/P1 adaptada (CEO autorizou 2026-12-12): docs index/operations/architecture, CHANGELOG, LICENSE, .editorconfig/.nvmrc/.gitattributes, `scripts/verify.mjs`, `ci.yml`, `dependabot.yml`. Ver secao de revisao abaixo.
- [x] **BAIXA** Triggers `wave2-auth-closure-trigger*.txt` da raiz removidos em 2026-12-12 (nenhum workflow referencia os paths — confirmado por grep; conteudo era nota de refresh manual pos-associacao JWKS). Restauraveis via revert se a associacao ainda depender deles.
- [ ] **BAIXA** Triar branches remotas antigas (dependabot/docs/fix) com aprovacao explicita por branch.

## Revisao multi-lente 2026-12-12 (raio-x)

- Inventario/auditoria/revisao completos em `docs/reports/REVIEW-2026-12-12-INVENTORY-AUDIT.md`; plano de arquitetura (Opcoes 1/2/3, fases 0-4) em `docs/architecture/ARCHITECTURE.md`.
- **CRITICA corrigida (Fase 0):** endpoint scaffold `GET /api/wave2-auth-closure` publico criava usuarios/tenants reais no Neon (trava so por `VERCEL_ENV`) — removido junto do ramo `?wave2=` em `app/page.js`, com guard no smoke/verify e assert 404 no `wave2-auth-e2e.yml`. Diagnostico standalone permanece em `scripts/wave2-browser-e2e.mjs`.
- Corrigido: `.env.example` real (7 vars do app; as 18 genericas nao sao lidas), `NEON_AUTH_BASE_URL` override nas rotas auth (fallback preview transitório), gate local `npm run verify` + `ci.yml` (verify+build), Node 24 pinado (`.nvmrc`), workflows endurecidos (`npm ci`, `persist-credentials: false`, concurrency, runner 24.04, `permissions` no wave2-auth-e2e), `.gitignore` de credenciais/build, `dependabot.yml` agrupado, `core-config.yaml` Windows, README com inventario de endpoints.
- **ALTA/externa:** billing GitHub — CI hospedado nao executa; protection/secret-scanning 403 no plano free. Fila Dependabot: 16 PRs abertos (#12 `next` 15.5.29 com o critical da raiz; demais vendor/health-dashboard) + drafts #10/#11 divergidos — triagem explicita pendente (majors so com CI executada).
- **Arquitetura Fase 1:** confirmar env na Vercel e tornar config fail-fast (sem default preview em codigo; inclui sheet id hardcoded do sync-status). **Fase 2:** `lib/server` compartilhado + testes comportamentais (tenant-check do `a2-session` hoje so atua com `p_tenant_id` no body de POST; GETs dependem do RLS). **Fase 3:** aposentar workflows Wave2 dormentes (branch `pc-wave2-frontend-cutover-v1` inexistente) e os 16 registros fantasmas da API apos sombra verde; Playwright pinado como devDependency.
- **Decisoes CEO:** billing/plano; destino dos workflows dormentes/fantasmas; branch orfa `pqb-v2...` (14 commits nao merged, PR #7 fechado sem merge — nao deletar sem decisao); drafts #10/#11; contrato LOCAL_ONLY do cliente a2 (401/503 retornam `ok:true`); canal de reporte em SECURITY.md.
- **Higiene:** headers de seguranca/CSP no `next.config`; CORS `*` nas rotas publicas; canary publico com `samples` ate 20 (amplificacao); worktree `remora` (BAIXA, ja registrada).

## Baseline

- 2026-12-12: inspecao + `npm test` (smoke gate) executado neste ciclo apos a mudanca documental; ver relatorio diario no playbook. Nenhuma logica de produto alterada.
