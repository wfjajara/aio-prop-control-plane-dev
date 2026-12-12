# AIOX runtime policy — aio-prop-control-plane-dev

- **Versao instalada:** 5.4.1 (`project-development`), via commit `3e3c9ea`
  (`.aiox-core/version.json` + `install-manifest.yaml`).
- **Fonte:** Synkra AIOX (`aiox-core install --quiet --merge`).
- **Diretorios versionados pelo install:** `.aiox-core/` (1.191 arquivos),
  `.claude/`, `.agents/`, `.codex/`, `.cursor/`, `.gemini/`, `.antigravity/`,
  `.kimi/`, `.github/agents/`.
- **Politica:** nao editar manualmente artefatos gerados do runtime; atualizar
  via AIOX. Mudancas de produto vao em `app/`, `public/`, `scripts/`,
  `tests/`, `docs/`, `.github/workflows/`.
- **Excecao L3 padronizada (2026-12-12):** flags do `core-config.yaml` para
  este Windows — `docker_mcp: false`, `coderabbit_integration: false`
  (mesmo padrao de `aio-hub`/`aio-digital-office`/`ai-agent-bridge`/`gpt-openbot-bridge`).
- **Verificacao:** `type .aiox-core\version.json` (Windows) / conferir
  `version` e `mode`; o smoke test asserta o manifesto de install.
- **Deps do snapshot:** alertas em `.aiox-core` e no health-dashboard sao
  escopo vendor — remediacao via upgrade do snapshot ou PRs Dependabot
  triados (ver backlog e `.github/dependabot.yml`), nao edicao manual de
  lock sem teste. Manifesto dual: raiz (`next`) e vendor sao trilhas separadas.
