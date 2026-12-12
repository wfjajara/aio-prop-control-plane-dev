# Docs index — aio-prop-control-plane-dev

## Operacao / status
- [Backlog / pendencias](operations/backlog.md)
- [Verification (gate local e cobertura)](operations/verification.md)
- [Environment baseline](operations/env-baseline.md)
- [AIOX runtime policy](operations/aiox-runtime.md)

## Arquitetura
- [Architecture](architecture/ARCHITECTURE.md) — rotas/componentes, opcoes
  avaliadas (1/2/3) e plano em fases (Opcao 1 adotada; Fase 0 aplicada).

## Reports (historicos, ponto-no-tempo)
- [Review 2026-12-12 — inventario/auditoria/revisao](reports/REVIEW-2026-12-12-INVENTORY-AUDIT.md)

## Fora de docs/
- [SECURITY (reporte de vulnerabilidade)](../SECURITY.md) — politica de reporte;
  nao confundir com modelo de ameacas.
- [CHANGELOG](../CHANGELOG.md) · [CONTRIBUTING](../CONTRIBUTING.md)
- Scripts de diagnostico/e2e: `scripts/wave2-auth-diagnose.mjs`,
  `scripts/wave2-browser-e2e.mjs`, `scripts/prc-wave1-browser-e2e.mjs`
  (executam signups reais; ver `operations/verification.md`).

> Convencao: `operations/` = fonte viva; `reports/` = evidencia datada
> (nao reescrever, so acrescentar novos reports).
