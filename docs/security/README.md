# Segurança — aio-prop-control-plane-dev

> Descreve o comportamento já enforced pelo código (2026-12-13). Política de
> reporte de vulnerabilidade: ver `../../SECURITY.md`.

- BFF Next.js: proxy para Neon Auth / Neon Data API com bearer passthrough;
  checagem de tenant via `p_tenant_id` nas rotas `/api/a2/[resource]`.
- CORS `*` está configurado em `/api/a2/[resource]` — risco conhecido de
  exposição cross-origin; restringir exige decisão de produto (origens reais).
- Contrato fail-closed: sem credenciais configuradas, rotas de sync retornam
  503 em vez de operar sem segredo.
- O scaffold público de signup (`wave2-auth-closure`) foi removido — a rota
  criava usuários reais via GET; scripts `wave2-*.mjs` executam signups reais
  e só devem rodar em ambiente controlado (ver verification.md).

Nunca commitar `.env` com valores reais; nomes de variáveis ficam em
`docs/operations/env-baseline.md` e `.env.example`.
