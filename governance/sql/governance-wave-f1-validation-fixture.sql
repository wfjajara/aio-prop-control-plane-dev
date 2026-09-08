-- Governance Wave F.1 Validation Fixture/Auth Context Stabilization
-- VALIDATION-ONLY contract. Do not apply to Production without explicit authorization.
--
-- Purpose: make the validation fixture binder resilient to the known intermittent
-- pg_session_jwt auth.user_id() initialization gap during fixture setup only.
-- Authorization gates are NOT relaxed: downstream F2 still requires auth.user_id(),
-- auth.jwt().sub, request claims/headers/Authorization, membership, role, ALLOW and
-- subject_has_permission(...) for every measured request.

CREATE OR REPLACE FUNCTION api_a2.preview_test_bind_tenant(p_slot text)
RETURNS TABLE(subject_id text, tenant_id uuid, user_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','saas','authz','auth','api_a2'
AS $$
DECLARE
  v_subject text;
  v_tenant uuid;
  v_user uuid;
  v_existing_other boolean;
BEGIN
  -- Prefer the canonical pg_session_jwt subject. The JWT sub fallback is allowed
  -- only for validation-fixture setup so an initialization gap cannot prevent the
  -- strict F2 gate from running. Missing both remains fail-closed.
  v_subject := nullif(btrim(auth.user_id()), '');
  IF v_subject IS NULL THEN
    v_subject := nullif(btrim(auth.jwt()->>'sub'), '');
  END IF;
  IF v_subject IS NULL THEN
    RAISE EXCEPTION 'AUTH_CONTEXT_REQUIRED_FOR_TEST_FIXTURE';
  END IF;

  IF upper(p_slot)='A' THEN
    v_tenant := '82b1109c-cfac-407b-a722-b80c1255732e'::uuid;
  ELSIF upper(p_slot)='B' THEN
    v_tenant := '190b78ac-28ee-45b1-ad9c-35b6dd90af59'::uuid;
  ELSE
    RAISE EXCEPTION 'INVALID_TEST_SLOT';
  END IF;

  SELECT u.user_id INTO v_user
  FROM saas.users u
  WHERE u.identity_provider_subject=v_subject;

  IF v_user IS NULL THEN
    INSERT INTO saas.users(identity_provider_subject,email,status,last_login_at)
    VALUES(v_subject,'preview-'||replace(v_subject,'-','')||'@example.test','TEST_FIXTURE',now())
    RETURNING saas.users.user_id INTO v_user;
  ELSE
    UPDATE saas.users SET last_login_at=now() WHERE saas.users.user_id=v_user;
  END IF;

  SELECT EXISTS(
    SELECT 1
    FROM authz.memberships m
    WHERE m.user_id=v_user
      AND m.tenant_id<>v_tenant
      AND m.status IN ('ACTIVE','TEST_FIXTURE')
  ) INTO v_existing_other;

  IF v_existing_other THEN
    RAISE EXCEPTION 'SUBJECT_ALREADY_BOUND_TO_OTHER_TENANT';
  END IF;

  INSERT INTO authz.memberships(tenant_id,user_id,status)
  VALUES(v_tenant,v_user,'TEST_FIXTURE')
  ON CONFLICT ON CONSTRAINT memberships_tenant_id_user_id_key
  DO UPDATE SET status='TEST_FIXTURE',expires_at=NULL;

  RETURN QUERY SELECT v_subject,v_tenant,v_user;
END;
$$;

REVOKE ALL ON FUNCTION api_a2.preview_test_bind_tenant(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api_a2.preview_test_bind_tenant(text) TO authenticated;
