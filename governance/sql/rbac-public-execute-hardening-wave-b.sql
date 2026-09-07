-- Governance Promotion Blocker Closure Wave B
-- Branch-only hardening. Do not apply to Production without explicit promotion authorization.
-- Validated on isolated Neon branch governance-wave-b-rbac-validate.

REVOKE EXECUTE ON FUNCTION api_a2.cockpit_profile_get(uuid,text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION api_a2.cockpit_profile_put(uuid,text,jsonb,bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION api_a2.passport_append(uuid,text,text,text,jsonb,text,text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION api_a2.outcome_append(uuid,text,text,text,jsonb,timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION api_a2.lifecycle_append(uuid,text,text,text,text,jsonb,timestamptz) FROM PUBLIC;

-- authenticated already has EXECUTE on all five RPCs. The intended postcondition is:
-- PUBLIC=false; authenticated=true for each critical RPC.
