# aio-prop-control-plane-dev

Control Plane de desenvolvimento do **AIO Prop**.

## Live Base Sync

Endpoint:

`GET /api/sync-status?build=<AIO_PROP_BUILD_ID>`

O endpoint consulta a Base Oficial do AIO Prop no servidor, compara a revisão mais recente da `Execution_Trace_Log` com o readback canônico do build informado e retorna um dos estados:

- `SYNCED`
- `UPDATE_PENDING`
- `STALE`
- `STATUS_UNAVAILABLE`

O contrato é fail-closed: erro de autenticação, credencial ausente, falha Google ou timestamp inválido nunca retorna verde.

### Variáveis de ambiente obrigatórias no Vercel

- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY`

O service account deve ter **Viewer** na Base Oficial. Nenhum segredo deve ser exposto ao HTML.

Opcionais:

- `AIO_PROP_BASE_SHEET_ID`
- `AIO_PROP_TRACE_SHEET`
