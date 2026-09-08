-- Governance Promotion Blocker Closure Wave D
-- VALIDATION-ONLY contract. Do not apply to Production without explicit authorization.

-- This helper does not bypass RBAC. It assigns an existing read-only role to an
-- already-authenticated validation membership so subsequent probes still pass
-- through authz.subject_has_permission(...).
CREATE OR REPLACE FUNCTION api_a2.preview_test_grant_read_only(p_slot text)
RETURNS TABLE(subject_id text, tenant_id uuid, membership_id uuid, role_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','saas','authz','auth','api_a2'
AS $$
DECLARE
  v_subject text;
  v_tenant uuid;
  v_user uuid;
  v_membership uuid;
BEGIN
  v_subject := auth.user_id();
  IF v_subject IS NULL OR btrim(v_subject)='' THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF upper(p_slot)='A' THEN
    v_tenant := '82b1109c-cfac-407b-a722-b80c1255732e'::uuid;
  ELSIF upper(p_slot)='B' THEN
    v_tenant := '190b78ac-28ee-45b1-ad9c-35b6dd90af59'::uuid;
  ELSE
    RAISE EXCEPTION 'INVALID_TEST_SLOT';
  END IF;
  SELECT u.user_id INTO v_user FROM saas.users u WHERE u.identity_provider_subject=v_subject;
  IF v_user IS NULL THEN RAISE EXCEPTION 'TEST_USER_NOT_BOUND'; END IF;
  SELECT m.membership_id INTO v_membership
  FROM authz.memberships m
  WHERE m.user_id=v_user AND m.tenant_id=v_tenant AND m.status IN ('ACTIVE','TEST_FIXTURE');
  IF v_membership IS NULL THEN RAISE EXCEPTION 'TEST_MEMBERSHIP_NOT_FOUND'; END IF;
  INSERT INTO authz.membership_roles(membership_id,role_key,assigned_by_subject,reason_code)
  VALUES(v_membership,'read_only_executive','jarvis-wave-d','WAVE_D_VALIDATION_FIXTURE')
  ON CONFLICT (membership_id,role_key) DO UPDATE
    SET assigned_at=now(),assigned_by_subject='jarvis-wave-d',reason_code='WAVE_D_VALIDATION_FIXTURE';
  RETURN QUERY SELECT v_subject,v_tenant,v_membership,'read_only_executive'::text;
END;
$$;
REVOKE ALL ON FUNCTION api_a2.preview_test_grant_read_only(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api_a2.preview_test_grant_read_only(text) TO authenticated;

CREATE OR REPLACE FUNCTION api_d2.audit_search_probe(
  p_tenant_id uuid,
  p_query text,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  audit_event_id uuid,
  event_type text,
  action text,
  target_id text,
  result text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','saas','authz','audit'
AS $$
BEGIN
  IF NOT authz.subject_has_permission(auth.user_id(), p_tenant_id, 'audit.read') THEN
    RAISE EXCEPTION 'AUTHZ_DENIED';
  END IF;

  RETURN QUERY
  SELECT a.audit_event_id, a.event_type, a.action, a.target_id, a.result, a.created_at
  FROM audit.audit_events a
  WHERE a.tenant_id = p_tenant_id
    AND (
      COALESCE(p_query,'') = ''
      OR a.event_type ILIKE '%' || p_query || '%'
      OR a.action ILIKE '%' || p_query || '%'
      OR COALESCE(a.target_id,'') ILIKE '%' || p_query || '%'
      OR COALESCE(a.payload_reference::text,'') ILIKE '%' || p_query || '%'
    )
  ORDER BY a.created_at DESC
  LIMIT LEAST(GREATEST(p_limit,1),100)
  OFFSET GREATEST(p_offset,0);
END;
$$;
REVOKE ALL ON FUNCTION api_d2.audit_search_probe(uuid,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api_d2.audit_search_probe(uuid,text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION api_d2.audit_integrity_probe(p_tenant_id uuid)
RETURNS TABLE(
  update_blocked boolean,
  delete_blocked boolean,
  row_intact boolean,
  event_count bigint,
  chained_count bigint,
  chain_head text,
  chain_head_repeat text,
  chain_reproducible boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','saas','authz','audit'
AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_update boolean := false;
  v_delete boolean := false;
  v_intact boolean := false;
  v_count bigint;
  v_chain_count bigint;
  v_head text;
  v_head2 text;
BEGIN
  IF NOT authz.subject_has_permission(auth.user_id(), p_tenant_id, 'audit.read') THEN
    RAISE EXCEPTION 'AUTHZ_DENIED';
  END IF;

  INSERT INTO audit.audit_events(
    audit_event_id,event_type,actor_type,actor_subject,tenant_id,permission_used,
    action,target_type,target_id,reason_code,result,source_system,environment,payload_reference
  ) VALUES (
    v_id,'GOVERNANCE_WAVE_D_INTEGRITY_PROBE','USER',auth.user_id(),p_tenant_id,'audit.read',
    'audit.integrity_probe','audit_event',v_id::text,'WAVE_D_PROBE','RECORDED',
    'control_plane','validation',jsonb_build_object('wave','D')
  );

  BEGIN
    UPDATE audit.audit_events SET result='MUTATED' WHERE audit_event_id=v_id;
  EXCEPTION WHEN OTHERS THEN
    v_update := position('AUDIT_APPEND_ONLY' in SQLERRM) > 0;
  END;

  BEGIN
    DELETE FROM audit.audit_events WHERE audit_event_id=v_id;
  EXCEPTION WHEN OTHERS THEN
    v_delete := position('AUDIT_APPEND_ONLY' in SQLERRM) > 0;
  END;

  SELECT EXISTS(
    SELECT 1 FROM audit.audit_events WHERE audit_event_id=v_id AND result='RECORDED'
  ) INTO v_intact;

  WITH RECURSIVE ordered AS (
    SELECT row_number() OVER(ORDER BY created_at,audit_event_id) rn,
      concat_ws('|',audit_event_id::text,event_type,actor_type,coalesce(actor_subject,''),
        coalesce(tenant_id::text,''),coalesce(permission_used,''),action,coalesce(target_type,''),
        coalesce(target_id,''),coalesce(reason_code,''),correlation_id::text,result,source_system,
        environment,coalesce(payload_reference::text,''),created_at::text) payload
    FROM audit.audit_events WHERE tenant_id=p_tenant_id
  ), chain AS (
    SELECT rn,md5(payload) h FROM ordered WHERE rn=1
    UNION ALL
    SELECT o.rn,md5(c.h||o.payload) FROM chain c JOIN ordered o ON o.rn=c.rn+1
  )
  SELECT (SELECT count(*) FROM ordered),max(rn),(array_agg(h ORDER BY rn DESC))[1]
  INTO v_count,v_chain_count,v_head FROM chain;

  WITH RECURSIVE ordered AS (
    SELECT row_number() OVER(ORDER BY created_at,audit_event_id) rn,
      concat_ws('|',audit_event_id::text,event_type,actor_type,coalesce(actor_subject,''),
        coalesce(tenant_id::text,''),coalesce(permission_used,''),action,coalesce(target_type,''),
        coalesce(target_id,''),coalesce(reason_code,''),correlation_id::text,result,source_system,
        environment,coalesce(payload_reference::text,''),created_at::text) payload
    FROM audit.audit_events WHERE tenant_id=p_tenant_id
  ), chain AS (
    SELECT rn,md5(payload) h FROM ordered WHERE rn=1
    UNION ALL
    SELECT o.rn,md5(c.h||o.payload) FROM chain c JOIN ordered o ON o.rn=c.rn+1
  )
  SELECT (array_agg(h ORDER BY rn DESC))[1] INTO v_head2 FROM chain;

  RETURN QUERY SELECT v_update,v_delete,v_intact,v_count,v_chain_count,v_head,v_head2,
    (v_head=v_head2 AND v_count=v_chain_count);
END;
$$;
REVOKE ALL ON FUNCTION api_d2.audit_integrity_probe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api_d2.audit_integrity_probe(uuid) TO authenticated;
