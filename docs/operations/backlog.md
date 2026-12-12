# Backlog operacional - aio-prop-control-plane-dev

Documento vivo de pendencias (padrao P1 do `aio-setup-playbook/aiox/repo-structure-standard.md`).
Criado pelo ciclo diario `repo-maintainer` em 2026-12-12 (correcao documental segura, sem mudanca de produto).

## Daily inspection 2026-12-12 (repo-maintainer)

- Inspected: branch `main` sync 0/0, working tree clean, sem stash/conflitos, `.env` nao rastreado, ultimo commit `fd37e6e` (smoke gate + `npm test` adicionados nesta data).
- **MEDIA - estrutura P0/P1 ausente**: sem `docs/README.md`, `docs/operations/*` (alem deste arquivo), `CHANGELOG.md`, `LICENSE`, `.editorconfig`, `.nvmrc`, `scripts/verify.*`. Ha workflows proprios (wave2/PRC), o que nao substitui o gate `verify` padrao. Estruturacao em onda propria, com aprovacao do CEO.
- **BAIXA - artefatos na raiz**: `wave2-auth-closure-trigger.txt` e `wave2-auth-closure-trigger-2.txt` rastreados na raiz (notas de trigger manual de workflow/YJWKS). Sinalizados, **nao movidos/deletados** automaticamente; mover para `docs/` ou `scripts/` exige confirmar se algum workflow depende do path.
- **BAIXA - worktree auxiliar**: worktree `remora` (`wfjajara/remora`, fora deste diretorio) limpo, sem upstream local configurado. Apenas registrado; nenhuma acao tomada.
- **ALTA (externa, herdada)**: alertas Dependabot em manifests vendorizados (`.aiox-core/health-dashboard`) e em `next` — majors exigem upgrade validado, nao merge em lote.

## Pendente

- [ ] **MEDIA** Onda de estruturacao P0/P1/P2 conforme `repo-structure-standard.md` (CEO agenda).
- [ ] **BAIXA** Decidir destino dos `wave2-*.txt` da raiz apos confirmar dependencia de workflows.
- [ ] **BAIXA** Triar branches remotas antigas (dependabot/docs/fix) com aprovacao explicita por branch.

## Baseline

- 2026-12-12: inspecao + `npm test` (smoke gate) executado neste ciclo apos a mudanca documental; ver relatorio diario no playbook. Nenhuma logica de produto alterada.
