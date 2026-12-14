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

- Inventario/auditoria/revisao de 2026-12-12 eram internos e foram removidos da arvore publica (`bdbe7aa`); plano de arquitetura (Opcoes 1/2/3, fases 0-4) vigente em `docs/architecture/ARCHITECTURE.md`.
- **CRITICA corrigida (Fase 0):** endpoint scaffold `GET /api/wave2-auth-closure` publico criava usuarios/tenants reais no Neon (trava so por `VERCEL_ENV`) — removido junto do ramo `?wave2=` em `app/page.js`, com guard no smoke/verify e assert 404 no `wave2-auth-e2e.yml`. Diagnostico standalone permanece em `scripts/wave2-browser-e2e.mjs`.
- Corrigido: `.env.example` real (7 vars do app; as 18 genericas nao sao lidas), `NEON_AUTH_BASE_URL` override nas rotas auth (fallback preview transitório), gate local `npm run verify` + `ci.yml` (verify+build), Node 24 pinado (`.nvmrc`), workflows endurecidos (`npm ci`, `persist-credentials: false`, concurrency, runner 24.04, `permissions` no wave2-auth-e2e), `.gitignore` de credenciais/build, `dependabot.yml` agrupado, `core-config.yaml` Windows, README com inventario de endpoints.
- **ALTA/externa:** billing GitHub — CI hospedado nao executa; protection/secret-scanning 403 no plano free. Fila Dependabot: 16 PRs abertos (#12 `next` 15.5.29 com o critical da raiz; demais vendor/health-dashboard) + drafts #10/#11 divergidos — triagem explicita pendente (majors so com CI executada).
- **Arquitetura Fase 1:** confirmar env na Vercel e tornar config fail-fast (sem default preview em codigo; inclui sheet id hardcoded do sync-status). **Fase 2:** `lib/server` compartilhado + testes comportamentais (tenant-check do `a2-session` hoje so atua com `p_tenant_id` no body de POST; GETs dependem do RLS). **Fase 3:** aposentar workflows Wave2 dormentes (branch `pc-wave2-frontend-cutover-v1` inexistente) e os 16 registros fantasmas da API apos sombra verde; Playwright pinado como devDependency.
- **Decisoes CEO:** billing/plano; destino dos workflows dormentes/fantasmas; branch orfa `pqb-v2...` (14 commits nao merged, PR #7 fechado sem merge — nao deletar sem decisao); drafts #10/#11; contrato LOCAL_ONLY do cliente a2 (401/503 retornam `ok:true`); canal de reporte em SECURITY.md.
- **Higiene:** headers de seguranca/CSP no `next.config`; CORS `*` nas rotas publicas; canary publico com `samples` ate 20 (amplificacao); worktree `remora` (BAIXA, ja registrada).

## Adendo 2026-12-13 (organizacao repo-a-repo)

- **Aplicado P1**: `scripts/verify.mjs` nao exige mais o workflow dormente
  `wave2-auth-e2e.yml` no required (os `wave2-*` disparam so em
  `pc-wave2-frontend-cutover-v1`, inexistente; em `main` valem `ci.yml` +
  `prc-wave1-browser-e2e.yml`). Filtro `paths:` removido do `ci.yml`
  (push e PR) — o gate roda em todo push/PR para `main`.
- **Aplicado P4**: dependabot npm com grupo `react` (`react` + `react-dom`
  no mesmo PR).
- **Aplicado P6**: `scripts/README.md` separa o gate (`verify.mjs`) dos
  diagnosticos/e2e dirigidos por workflow.
- **P2 evidencia CI (runs observadas em main, 2026-12-13)**: PR #12
  (dependabot next) mergeado, run `49065848702` **failure**; PR #40
  (react-dom), run `49065860971` **failure**; PR #38 (react 19.3.1), run
  `49066484292` success; PR #32 (actions), run `49065576410` success.
  Nao afirmar "CI verde" na main: ha failures observados (causas nao
  investigadas nesta rodada). React esta em 19.3.1 no `package.json`.
- **P3 registrado (nao aplicado)**: alinhar `engines.node` de `>=20` para
  `>=24.0.0` (pin do `.nvmrc`/CI = 24). Pre-condicao: confirmar runtime
  Node >=24 na Vercel antes de subir o piso; ate la manter `>=20`.

## Manutencao completa 2026-12-13 (prompt aiox-prompt-manutencao-completa)

Alvo por descoberta automatica: sessao dentro deste repo = somente este repo.
Revisao multiagente (architect/security, devops/docs; dev/QA refeita no ciclo)
e lote autonomo aplicado — detalhe e evidencia em
`docs/reports/maintenance-2026-12-13.md`. Re-baseline de 2026-12-13 (supera
snapshot de PRs na secao de revisao 2026-12-12): `gh pr list` = 0 abertos,
`gh issue list` = 0 abertos; `npm audit --omit=dev` (raiz) = 0 vulnerabilidades;
57 alertas Dependabot abertos (1 critical, 33 high, 20 medium, 3 low) **todos**
em manifests vendorizados `.aiox-core` (congelados por `ad32442`) — nenhum na raiz.

- [x] **P1 docs/gate**: refs mortas ao relatorio interno removido (`docs/README.md`,
  backlog) corrigidas; narrativa CI/billing sincronizada com runs observadas
  (README/CHANGELOG/verification); `verify.mjs` exige `docs/security/README.md` +
  `scripts/README.md`, inclui security/changelog no guard de encoding e valida
  que links locais de `docs/README.md` resolvem; `SECURITY.md` nao afirma mais
  repo privado (repo e publico).
- [x] **P1 seguranca (lote seguro)**: headers sem CSP em `next.config.mjs`;
  bridge nao posta estado de sessao para `'*'` pre-aprovacao; proxy auth rejeita
  segmentos `.`/`..` e codifica cada segmento; respostas de erro dos proxies
  retornam codigos estaveis em vez de mensagens de erro upstream.
- [ ] **P0 condicional (CEO/ops)**: confirmar env de producao na Vercel
  (`NEON_AUTH_BASE_URL`, `NEON_DATA_API_URL`, `NEON_AUTH_JWKS_URL`,
  `AIO_PROP_BASE_SHEET_ID` em todos os escopos) antes da Fase 1 fail-fast
  remover os defaults preview hardcoded — remover antes quebra auth prod.
- [ ] **P1 (CEO)**: allowlist de paths do proxy auth; aperto do tenant-check
  (`a2-session` so atua com `p_tenant_id` em POST; `a2` bearer sem check —
  enforcement real e o RLS Neon, Fase 2); CORS `*` em `a2`/`a2/status`/
  `sync-status`/`ops/canary`; gating do canary publico (contrato de CI);
  canal privado formal de reporte de vulnerabilidade (SECURITY.md).
- [ ] **P1/P2 (CEO)**: workflow PRC Wave1 cria signups reais em prod a cada
  push para main (incl. docs-only) — restringir/dispatch manual e decisao CEO;
  destino dos workflows wave2 dormentes (Fase 3); triagem de branches remotas
  antigas e alertas vendorizados (1 por branch/alerta, nunca merge em lote);
  ignore do major `next` ate validacao; elevar `engines.node` para `>=24`
  apos confirmar runtime Node >=24 na Vercel (P3 de 2026-12-13 mantido).
- [ ] **P2 (devops)**: root-cause das runs com failure `49065848702` (PR #12) e
  `49065860971` (PR #40) — nao afirmar "CI verde" na main ate investigar.
- Registro: audit multi-repo nao rastreado que estava em `docs/reports/`
  preservado no playbook (fora desta arvore publica) e ignorado via
  `.gitignore`; suas afirmacoes sobre este repo (sem `.nvmrc`/CI) estavam
  materialmente erradas — nao reintroduzir.

## Baseline

- 2026-12-12: inspecao + `npm test` (smoke gate) executado neste ciclo apos a mudanca documental; ver relatorio diario no playbook. Nenhuma logica de produto alterada.

## Registro 2026-12-13 (onda estate - manutencao)

- [x] **Secret scanning + push protection + Dependabot security updates habilitados** no GitHub (security_and_analysis = enabled nos tres) e Dependabot alerts ativados - ver padrao em aio-setup-playbook/aiox/repo-structure-standard.md (secao seguranca de repositorio).
- [x] **PRs draft obsoletos de 2026-11-27 fechados como superseded** quando aplicavel (conteudo ja incorporado em main); nenhum merge forcado.
- [x] **Correcoes seguras desta onda** aplicadas e verificadas localmente (verify ALL OK onde existe).
