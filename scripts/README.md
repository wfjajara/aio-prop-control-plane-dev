# scripts/

> Gate local canonico: `verify.mjs` (`npm run verify`, espelhado no CI).
> Todo o resto nesta pasta e diagnostico/e2e dirigido por workflow —
> nao faz parte do gate local padrao (ver `docs/operations/verification.md`).

| Script | Tipo | Disparo |
|---|---|---|
| `verify.mjs` | GATE local (estrutura + smoke) | `npm run verify`; workflow `ci.yml` (job verify-and-build) |
| `prc-wave1-browser-e2e.mjs` | e2e browser (Playwright) | workflow `prc-wave1-browser-e2e.yml` (ativo em `main`) |
| `wave2-auth-diagnose.mjs` | diagnostico de auth (Playwright) | workflow `wave2-auth-diagnose.yml` — dormente em `main` |
| `wave2-browser-e2e.mjs` | e2e browser wave2 (Playwright) | workflow `wave2-browser-e2e.yml` — dormente em `main` |

Nota wave2 (2026-12-13): os workflows `wave2-*` disparam apenas na branch
`pc-wave2-frontend-cutover-v1` (inexistente) ou por dispatch manual; por
isso nao entram no required do `verify.mjs` — exigir um workflow dormente
tornaria o gate local dependente de artefato sem disparo em `main`.
Reavaliar na promocao da branch de cutover (Fase 3).
