# Contribuindo

- Branches curtas a partir da branch padrão (`feat/<slug>` ou `fix/<slug>`); PRs pequenos e com prazo.
- Nunca commite segredos, tokens ou arquivos `.env`.
- Rode o gate local antes de abrir o PR: `npm run verify` (estrutura + guards + smoke tests; não há lint configurado). Node oficial: 24 (`.nvmrc`); dependências via `npm ci`.
- Merge somente com checks verdes (enquanto o GitHub Actions estiver bloqueado por billing, revisão manual explícita do mantenedor + `npm run verify` verde local).
