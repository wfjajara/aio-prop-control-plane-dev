# Política de Segurança

## Reportando uma vulnerabilidade

Este repositório é **público** e mantido por um único owner (correção factual de 2026-12-13; o texto anterior afirmava repositório privado). Para reportar uma vulnerabilidade, **não abra uma issue pública com detalhes sensíveis**. Contate o mantenedor pelo perfil no GitHub (<https://github.com/wfjajara>) com descrição, passos para reproduzir (sem segredos reais — use valores fictícios) e, se houver, logs ou provas de conceito. Canal privado formal (ex.: GitHub Private Vulnerability Reporting) ainda nao esta configurado como padrao — pendencia registrada em `docs/operations/backlog.md`.

## Versões suportadas

| Versão | Suporte |
|---|---|
| branch padrão (HEAD) | ✅ correções de segurança |
| releases antigas | ❌ |

## Escopo de interesse

- exposição de segredos em código/workflows/artefatos;
- abuso de tokens de Actions;
- bypass de autenticação/autorização ou execução remota de código via entradas não confiáveis.
