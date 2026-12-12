# Checklist r?pido (por repo)

## Inspe??o
- [ ] git status / sync (`ahead/behind`) / branch / remote / ?ltimo commit
- [ ] altera??es desde ?ltima inspe??o (git log/diff)
- [ ] estrutura de pastas; arquivos tempor?rios/duplicados/obsoletos
- [ ] docs consistentes; refs/links v?lidos
- [ ] conflitos/altera??es n?o conclu?das

## Auditoria (padr?o AIOX)
- [ ] docs taxonomy + ?ndice
- [ ] env baseline + .env.example alinhado (sem segredos)
- [ ] README/CHANGELOG/CONTRIBUTING/LICENSE/.editorconfig/.nvmrc
- [ ] CI workflow presente
- [ ] separa??o c?digo/docs/testes/artefatos
- [ ] AIOX runtime policy registrada

## Valida??o
- [ ] testes/verify executados (evid?ncia)
- [ ] nenhuma regress?o funcional
- [ ] git limpo e sincronizado 0/0 ap?s push

## Registro
- [ ] backlog atualizado (classifica??o + evid?ncia)
- [ ] playbook atualizado + `python .\scripts\build_index.py` + `python .\scripts\validate.py --strict`
- [ ] relat?rio (quando ciclo di?rio)
