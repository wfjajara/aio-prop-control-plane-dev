(function (global) {
  "use strict";

  const DEFAULT_BASE = "https://aio-prop-control-plane-dev-wfjajara-2123s-projects.vercel.app/api/a2";
  const LOCAL_PREFIX = "aio.prop.a2.local.v1.";

  function now() { return new Date().toISOString(); }
  function safeParse(value, fallback) { try { return JSON.parse(value); } catch (_) { return fallback; } }
  function localGet(key) { try { return safeParse(localStorage.getItem(LOCAL_PREFIX + key), null); } catch (_) { return null; } }
  function localSet(key, value) { try { localStorage.setItem(LOCAL_PREFIX + key, JSON.stringify(value)); return true; } catch (_) { return false; } }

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
      return { ok: true, status: remote.status, persistence: "LOCAL_ONLY", unsynced: true, fail_closed: true, data: localGet("cockpit." + profileKey), remote_error: remote };
    }

    async function putCockpitProfile(tenantId, profileKey, profile, expectedVersion) {
      const remote = await request("cockpit_profile_put", "POST", {
        p_tenant_id: tenantId,
        p_profile_key: profileKey,
        p_profile: profile,
        p_expected_version: expectedVersion == null ? null : expectedVersion
      });
      if (remote.ok) return Object.assign(remote, { persistence: "REMOTE" });
      const localRecord = { profile, expected_version: expectedVersion == null ? null : expectedVersion, saved_at: now(), sync_state: "LOCAL_ONLY_UNSYNCED" };
      localSet("cockpit." + profileKey, localRecord);
      return { ok: true, status: remote.status, persistence: "LOCAL_ONLY", unsynced: true, fail_closed: true, data: localRecord, remote_error: remote };
    }

    async function appendLocalFirst(kind, resource, tenantId, payload) {
      const event = Object.assign({}, payload, { tenant_id: tenantId, local_recorded_at: now(), sync_state: "LOCAL_ONLY_UNSYNCED" });
      const key = kind + ".events";
      const list = localGet(key) || [];
      list.push(event);
      localSet(key, list);
      const remote = await request(resource, "POST", payload);
      if (remote.ok) return Object.assign(remote, { persistence: "REMOTE", local_shadow: event });
      return { ok: true, status: remote.status, persistence: "LOCAL_ONLY", unsynced: true, fail_closed: true, data: event, remote_error: remote };
    }

    function appendDecisionPassport(tenantId, payload) {
      return appendLocalFirst("passport", "passport_append", tenantId, Object.assign({ p_tenant_id: tenantId }, payload));
    }

    function appendOutcome(tenantId, payload) {
      return appendLocalFirst("outcome", "outcome_append", tenantId, Object.assign({ p_tenant_id: tenantId }, payload));
    }

    function appendLifecycle(tenantId, payload) {
      return appendLocalFirst("lifecycle", "lifecycle_append", tenantId, Object.assign({ p_tenant_id: tenantId }, payload));
    }

    async function getDecisionProEntitlements() {
      const remote = await request("decision_pro_entitlements", "GET");
      if (remote.ok) return Object.assign(remote, { entitlement_state: "REMOTE_VERIFIED" });
      return { ok: false, status: remote.status, entitlement_state: "LOCKED_UNVERIFIED", fail_closed: true, data: [], remote_error: remote };
    }

    return {
      version: "A2-FRONTEND-CUTOVER-v1",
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

  global.AIOPropA2 = { createClient, version: "A2-FRONTEND-CUTOVER-v1" };
})(window);
