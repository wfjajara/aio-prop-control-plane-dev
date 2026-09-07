(function (global) {
  "use strict";

  const DEFAULT_BASE = "https://aio-prop-control-plane-dev-wfjajara-2123s-projects.vercel.app/api/a2";
  const LOCAL_PREFIX = "aio.prop.a2.local.v1.";

  function now() { return new Date().toISOString(); }
  function safeParse(value, fallback) { try { return JSON.parse(value); } catch (_) { return fallback; } }
  function localGet(key) { try { return safeParse(localStorage.getItem(LOCAL_PREFIX + key), null); } catch (_) { return null; } }
  function localSet(key, value) { try { localStorage.setItem(LOCAL_PREFIX + key, JSON.stringify(value)); return true; } catch (_) { return false; } }
  function fallbackEligible(remote) {
    return !!remote && [0, 401, 408, 424, 502, 503, 504].includes(Number(remote.status));
  }

  function createClient(options) {
    const config = Object.assign({ baseUrl: DEFAULT_BASE, getAccessToken: null }, options || {});

    async function token() {
      if (typeof config.getAccessToken !== "function") return null;
      try { return await config.getAccessToken(); } catch (_) { return null; }
    }

    async function request(resource, method, payload, query) {
      const accessToken = await token();
      if (!accessToken) return { ok: false, status: 401, state: "LOCAL_ONLY_AUTH_UNAVAILABLE", fail_closed: true };
      const suffix = query ? "?" + new URLSearchParams(query).toString() : "";
      try {
        const res = await fetch(config.baseUrl.replace(/\/$/, "") + "/" + resource + suffix, {
          method: method || "GET",
          headers: {
            "content-type": "application/json",
            "authorization": "Bearer " + accessToken,
            "prefer": "return=representation"
          },
          body: payload == null ? undefined : JSON.stringify(payload),
          cache: "no-store"
        });
        const text = await res.text();
        const data = safeParse(text, text || null);
        return { ok: res.ok, status: res.status, data, fail_closed: !res.ok };
      } catch (error) {
        return { ok: false, status: 0, state: "LOCAL_ONLY_BACKEND_UNAVAILABLE", reason: String(error && error.message || error), fail_closed: true };
      }
    }

    async function status() {
      try {
        const res = await fetch(config.baseUrl.replace(/\/$/, "") + "/status", { cache: "no-store" });
        const text = await res.text();
        return { ok: res.ok, status: res.status, data: safeParse(text, text || null) };
      } catch (error) {
        return { ok: false, status: 0, data: { status: "BACKEND_UNAVAILABLE", fail_closed: true, reason: String(error && error.message || error) } };
      }
    }

    async function getCockpitProfile(tenantId, profileKey) {
      const remote = await request("cockpit_profile_get", "POST", { p_tenant_id: tenantId, p_profile_key: profileKey });
      if (remote.ok) return Object.assign(remote, { persistence: "REMOTE" });
      if (!fallbackEligible(remote)) return Object.assign(remote, { persistence: "NONE", unsynced: false, fail_closed: true });
      return { ok: true, status: remote.status, persistence: "LOCAL_ONLY", unsynced: true, fail_closed: true, data: localGet("cockpit." + profileKey), remote_error: remote };
    }

    async function putCockpitProfile(tenantId, profileKey, profile, expectedVersion) {
      const remote = await request("cockpit_profile_put", "POST", {
        p_tenant_id: tenantId,
        p_profile_key: profileKey,
        p_payload: profile,
        p_expected_version: expectedVersion == null ? null : expectedVersion
      });
      if (remote.ok) return Object.assign(remote, { persistence: "REMOTE" });
      if (!fallbackEligible(remote)) return Object.assign(remote, { persistence: "NONE", unsynced: false, fail_closed: true });
      const localRecord = { profile, expected_version: expectedVersion == null ? null : expectedVersion, saved_at: now(), sync_state: "LOCAL_ONLY_UNSYNCED" };
      localSet("cockpit." + profileKey, localRecord);
      return { ok: true, status: remote.status, persistence: "LOCAL_ONLY", unsynced: true, fail_closed: true, data: localRecord, remote_error: remote };
    }

    function saveLocalEvent(kind, tenantId, semanticPayload) {
      const event = Object.assign({}, semanticPayload, { tenant_id: tenantId, local_recorded_at: now(), sync_state: "LOCAL_ONLY_UNSYNCED" });
      const key = kind + ".events";
      const list = localGet(key) || [];
      list.push(event);
      localSet(key, list);
      return event;
    }

    async function appendWithFallback(kind, resource, tenantId, rpcPayload, semanticPayload) {
      const remote = await request(resource, "POST", rpcPayload);
      if (remote.ok) return Object.assign(remote, { persistence: "REMOTE", unsynced: false });
      if (!fallbackEligible(remote)) return Object.assign(remote, { persistence: "NONE", unsynced: false, fail_closed: true });
      const event = saveLocalEvent(kind, tenantId, semanticPayload);
      return { ok: true, status: remote.status, persistence: "LOCAL_ONLY", unsynced: true, fail_closed: true, data: event, remote_error: remote };
    }

    function appendDecisionPassport(tenantId, payload) {
      const p = payload || {};
      return appendWithFallback("passport", "passport_append", tenantId, {
        p_tenant_id: tenantId,
        p_firm_id: p.firm_id || null,
        p_program_id: p.program_id || null,
        p_decision_state: p.decision_state || "UNSPECIFIED",
        p_payload: p.payload || {},
        p_snapshot_version: p.snapshot_version || "A2-FRONTEND-CUTOVER-v1",
        p_content_sha256: p.content_sha256 || null
      }, p);
    }

    function appendOutcome(tenantId, payload) {
      const p = payload || {};
      return appendWithFallback("outcome", "outcome_append", tenantId, {
        p_tenant_id: tenantId,
        p_firm_id: p.firm_id || null,
        p_program_id: p.program_id || null,
        p_observed_outcome: p.observed_outcome || p.outcome || "OTHER_OBSERVED",
        p_payload: p.payload || {},
        p_observed_at: p.observed_at || now()
      }, p);
    }

    function appendLifecycle(tenantId, payload) {
      const p = payload || {};
      return appendWithFallback("lifecycle", "lifecycle_append", tenantId, {
        p_tenant_id: tenantId,
        p_firm_id: p.firm_id || null,
        p_program_id: p.program_id || null,
        p_lifecycle_stage: p.lifecycle_stage || p.stage || "UNKNOWN",
        p_previous_stage: p.previous_stage || null,
        p_payload: p.payload || {},
        p_observed_at: p.observed_at || now()
      }, p);
    }

    async function getDecisionProEntitlements() {
      const remote = await request("decision_pro_entitlements", "GET");
      if (remote.ok) return Object.assign(remote, { entitlement_state: "REMOTE_VERIFIED" });
      return { ok: false, status: remote.status, entitlement_state: "LOCKED_UNVERIFIED", fail_closed: true, data: [], remote_error: remote };
    }

    return {
      version: "A2-FRONTEND-CUTOVER-v1.1",
      status,
      getCockpitProfile,
      putCockpitProfile,
      appendDecisionPassport,
      appendOutcome,
      appendLifecycle,
      getDecisionProEntitlements,
      rawRequest: request
    };
  }

  global.AIOPropA2 = { createClient, version: "A2-FRONTEND-CUTOVER-v1.1" };
})(window);
