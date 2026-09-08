-- Governance Wave F.2 JWT/Data API Trust-Boundary Diagnosis
-- VALIDATION ONLY. Do not apply to Production without explicit authorization.
-- Pre-bind probes: no tenant, membership, role assignment, permission check or subject_has_permission call.
-- Returns only role/presence booleans. Never returns JWT, JWK, cookie, subject, Authorization value, headers or PII.

create or replace function api_a2.authz_context_probe_f2()
returns table(
  role_setting text,
  request_claims_present boolean,
  request_headers_present boolean,
  authorization_header_present boolean,
  auth_jwt_call_ok boolean,
  auth_jwt_present boolean,
  auth_jwt_sub_present boolean,
  auth_user_id_call_ok boolean,
  auth_user_id_present boolean
)
language plpgsql
stable
security definer
set search_path to 'pg_catalog','auth'
as $$
declare
  v_claims_text text;
  v_headers_text text;
  v_headers jsonb;
  v_jwt jsonb;
  v_user text;
  v_jwt_call_ok boolean := true;
  v_user_call_ok boolean := true;
begin
  v_claims_text := current_setting('request.jwt.claims', true);
  v_headers_text := current_setting('request.headers', true);
  begin
    v_headers := nullif(v_headers_text, '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  begin
    v_jwt := auth.jwt();
  exception when others then
    v_jwt_call_ok := false;
    v_jwt := null;
  end;
  begin
    v_user := auth.user_id();
  exception when others then
    v_user_call_ok := false;
    v_user := null;
  end;
  return query select
    current_setting('role', true),
    (v_claims_text is not null and btrim(v_claims_text) <> ''),
    (v_headers_text is not null and btrim(v_headers_text) <> ''),
    exists (select 1 from jsonb_object_keys(coalesce(v_headers, '{}'::jsonb)) as h(key) where lower(h.key) = 'authorization'),
    v_jwt_call_ok,
    (v_jwt is not null and v_jwt <> '{}'::jsonb),
    (nullif(v_jwt ->> 'sub', '') is not null),
    v_user_call_ok,
    (v_user is not null and btrim(v_user) <> '');
end $$;

revoke all on function api_a2.authz_context_probe_f2() from public;
grant execute on function api_a2.authz_context_probe_f2() to authenticated;
comment on function api_a2.authz_context_probe_f2() is
'VALIDATION ONLY Wave F.2 pre-bind trust-boundary probe. No membership/AuthZ dependency; returns presence booleans only; no JWT, subject, header values, cookie or PII.';

-- Provider/runtime discriminator. Adds only presence booleans for pg_session_jwt GUCs.
create or replace function api_a2.authz_context_probe_f2_provider()
returns table(
  role_setting text,
  request_claims_present boolean,
  request_headers_present boolean,
  authorization_header_present boolean,
  pg_session_jwk_present boolean,
  pg_session_jwt_present boolean,
  auth_jwt_call_ok boolean,
  auth_jwt_present boolean,
  auth_jwt_sub_present boolean,
  auth_user_id_call_ok boolean,
  auth_user_id_present boolean
)
language plpgsql
stable
security definer
set search_path to 'pg_catalog','auth'
as $$
declare
  v_claims_text text;
  v_headers_text text;
  v_headers jsonb;
  v_jwk_text text;
  v_runtime_jwt_text text;
  v_jwt jsonb;
  v_user text;
  v_jwt_call_ok boolean := true;
  v_user_call_ok boolean := true;
begin
  v_claims_text := current_setting('request.jwt.claims', true);
  v_headers_text := current_setting('request.headers', true);
  v_jwk_text := current_setting('pg_session_jwt.jwk', true);
  v_runtime_jwt_text := current_setting('pg_session_jwt.jwt', true);

  begin
    v_headers := nullif(v_headers_text, '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  begin
    v_jwt := auth.jwt();
  exception when others then
    v_jwt_call_ok := false;
    v_jwt := null;
  end;
  begin
    v_user := auth.user_id();
  exception when others then
    v_user_call_ok := false;
    v_user := null;
  end;

  return query select
    current_setting('role', true),
    (v_claims_text is not null and btrim(v_claims_text) <> ''),
    (v_headers_text is not null and btrim(v_headers_text) <> ''),
    exists (select 1 from jsonb_object_keys(coalesce(v_headers, '{}'::jsonb)) as h(key) where lower(h.key) = 'authorization'),
    (v_jwk_text is not null and btrim(v_jwk_text) <> ''),
    (v_runtime_jwt_text is not null and btrim(v_runtime_jwt_text) <> ''),
    v_jwt_call_ok,
    (v_jwt is not null and v_jwt <> '{}'::jsonb),
    (nullif(v_jwt ->> 'sub', '') is not null),
    v_user_call_ok,
    (v_user is not null and btrim(v_user) <> '');
end $$;

revoke all on function api_a2.authz_context_probe_f2_provider() from public;
grant execute on function api_a2.authz_context_probe_f2_provider() to authenticated;
comment on function api_a2.authz_context_probe_f2_provider() is
'VALIDATION ONLY Wave F.2 provider/runtime discriminator. Returns only presence booleans for request context and pg_session_jwt JWK/JWT GUCs; never returns their values or PII.';
