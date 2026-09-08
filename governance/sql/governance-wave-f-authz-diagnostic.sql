-- Governance Concurrent AuthZ Stabilization Wave F
-- VALIDATION ONLY. Do not apply to Production without explicit authorization.
-- Returns only presence flags, irreversible fingerprints, counts and backend/request metadata.
-- It does not return JWTs, cookies, Authorization values, raw subjects, emails or other PII.

create or replace function api_d2.authz_context_probe_f2(
  p_tenant_id uuid,
  p_permission_key text,
  p_request_seq integer,
  p_correlation_id uuid
)
returns table(
  request_seq integer,
  correlation_id uuid,
  backend_pid integer,
  role_setting text,
  user_id_present boolean,
  user_id_fingerprint text,
  jwt_sub_present boolean,
  jwt_sub_fingerprint text,
  request_claims_present boolean,
  request_headers_present boolean,
  authorization_header_present boolean,
  membership_count integer,
  role_count integer,
  allow_count integer,
  permission_allowed boolean
)
language plpgsql
stable
security definer
set search_path to 'pg_catalog','saas','authz','auth'
as $$
declare
  v_user text;
  v_sub text;
  v_claims text;
  v_headers_text text;
  v_headers jsonb;
  v_user_id uuid;
begin
  v_user := auth.user_id();
  v_sub := nullif(auth.jwt()->>'sub','');
  v_claims := current_setting('request.jwt.claims',true);
  v_headers_text := current_setting('request.headers',true);
  begin
    v_headers := nullif(v_headers_text,'')::jsonb;
  exception when others then
    v_headers := null;
  end;

  select u.user_id into v_user_id
  from saas.users u
  where u.identity_provider_subject=coalesce(v_user,v_sub)
  limit 1;

  return query select
    p_request_seq,
    p_correlation_id,
    pg_backend_pid(),
    current_setting('role',true),
    (v_user is not null and btrim(v_user)<>''),
    case when v_user is null or btrim(v_user)='' then null else md5(v_user) end,
    (v_sub is not null and btrim(v_sub)<>''),
    case when v_sub is null or btrim(v_sub)='' then null else md5(v_sub) end,
    (v_claims is not null and btrim(v_claims)<>''),
    (v_headers_text is not null and btrim(v_headers_text)<>''),
    (v_headers ? 'authorization'),
    (select count(*)::int from authz.memberships m
      where m.user_id=v_user_id and m.tenant_id=p_tenant_id
        and m.status in ('ACTIVE','TEST_FIXTURE')
        and (m.expires_at is null or m.expires_at>now())),
    (select count(*)::int from authz.membership_roles mr
      join authz.memberships m on m.membership_id=mr.membership_id
      where m.user_id=v_user_id and m.tenant_id=p_tenant_id
        and m.status in ('ACTIVE','TEST_FIXTURE')),
    (select count(*)::int from authz.memberships m
      join authz.membership_roles mr on mr.membership_id=m.membership_id
      join authz.role_permissions rp on rp.role_key=mr.role_key
      where m.user_id=v_user_id and m.tenant_id=p_tenant_id
        and m.status in ('ACTIVE','TEST_FIXTURE')
        and rp.permission_key=p_permission_key and rp.matrix_effect='ALLOW'),
    authz.subject_has_permission(coalesce(v_user,v_sub),p_tenant_id,p_permission_key);
end $$;

revoke all on function api_d2.authz_context_probe_f2(uuid,text,integer,uuid) from public;
grant execute on function api_d2.authz_context_probe_f2(uuid,text,integer,uuid) to authenticated;
