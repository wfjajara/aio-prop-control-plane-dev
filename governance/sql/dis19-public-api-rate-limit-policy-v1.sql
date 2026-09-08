-- DIS-19 Public API Rate-Limit Policy v1
-- Approved: APR-20260907-DIS19-RL-V1-001
-- Development/Preview closure only; no Production promotion.

CREATE SCHEMA IF NOT EXISTS aio_ops;

CREATE TABLE IF NOT EXISTS aio_ops.rate_limit_buckets (
  namespace text NOT NULL,
  subject_hash text NOT NULL,
  window_start timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (namespace, subject_hash, window_start)
);
CREATE INDEX IF NOT EXISTS rate_limit_buckets_expires_at_idx ON aio_ops.rate_limit_buckets (expires_at);

CREATE TABLE IF NOT EXISTS aio_ops.inflight_leases (
  namespace text NOT NULL,
  subject_hash text NOT NULL,
  lease_id text NOT NULL,
  acquired_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (namespace, subject_hash, lease_id)
);
CREATE INDEX IF NOT EXISTS inflight_leases_expires_at_idx ON aio_ops.inflight_leases (expires_at);

CREATE OR REPLACE FUNCTION aio_ops.rate_limit_consume(p_namespace text,p_subject_hash text,p_limit integer,p_window_seconds integer)
RETURNS TABLE(allowed boolean,remaining integer,retry_after_seconds integer,observed_count integer,reset_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, aio_ops AS $function$
DECLARE v_now timestamptz:=clock_timestamp();v_window_start timestamptz;v_reset_at timestamptz;v_count integer;
BEGIN
  IF p_namespace IS NULL OR btrim(p_namespace)='' THEN RAISE EXCEPTION 'RATE_LIMIT_NAMESPACE_REQUIRED'; END IF;
  IF p_subject_hash IS NULL OR btrim(p_subject_hash)='' THEN RAISE EXCEPTION 'RATE_LIMIT_SUBJECT_REQUIRED'; END IF;
  IF p_limit<1 OR p_window_seconds<1 THEN RAISE EXCEPTION 'RATE_LIMIT_CONTRACT_INVALID'; END IF;
  DELETE FROM aio_ops.rate_limit_buckets WHERE namespace=p_namespace AND subject_hash=p_subject_hash AND expires_at<v_now;
  v_window_start:=to_timestamp(floor(extract(epoch FROM v_now)/p_window_seconds)*p_window_seconds);
  v_reset_at:=v_window_start+make_interval(secs=>p_window_seconds);
  INSERT INTO aio_ops.rate_limit_buckets AS b(namespace,subject_hash,window_start,expires_at,request_count)
  VALUES(p_namespace,p_subject_hash,v_window_start,v_reset_at+make_interval(secs=>p_window_seconds),1)
  ON CONFLICT(namespace,subject_hash,window_start) DO UPDATE SET request_count=b.request_count+1,expires_at=EXCLUDED.expires_at
  RETURNING request_count INTO v_count;
  RETURN QUERY SELECT v_count<=p_limit,greatest(0,p_limit-v_count),greatest(1,ceil(extract(epoch FROM(v_reset_at-v_now)))::integer),v_count,v_reset_at;
END $function$;

CREATE OR REPLACE FUNCTION aio_ops.dis19_rate_limit_acquire(p_subject_hash text,p_lease_id text)
RETURNS TABLE(allowed boolean,status_code integer,reason text,minute_remaining integer,burst_remaining integer,inflight_count integer,retry_after_seconds integer,granted_lease_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, aio_ops AS $function$
DECLARE v_now timestamptz:=clock_timestamp();v_active integer:=0;v_allowed boolean;v_remaining integer;v_retry integer;v_count integer;v_reset timestamptz;v_minute_remaining integer;v_burst_remaining integer;
BEGIN
  IF p_subject_hash IS NULL OR btrim(p_subject_hash)='' THEN RAISE EXCEPTION 'RATE_LIMIT_SUBJECT_REQUIRED'; END IF;
  IF p_lease_id IS NULL OR btrim(p_lease_id)='' THEN RAISE EXCEPTION 'RATE_LIMIT_LEASE_REQUIRED'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('DIS19:v1:'||p_subject_hash,0));
  DELETE FROM aio_ops.inflight_leases WHERE namespace='DIS19:v1' AND subject_hash=p_subject_hash AND expires_at<=v_now;
  SELECT count(*)::integer INTO v_active FROM aio_ops.inflight_leases WHERE namespace='DIS19:v1' AND subject_hash=p_subject_hash AND expires_at>v_now;
  IF v_active>=4 THEN RETURN QUERY SELECT false,429,'INFLIGHT_LIMIT_EXCEEDED'::text,NULL::integer,NULL::integer,v_active,1,NULL::text;RETURN;END IF;
  SELECT r.allowed,r.remaining,r.retry_after_seconds,r.observed_count,r.reset_at INTO v_allowed,v_remaining,v_retry,v_count,v_reset FROM aio_ops.rate_limit_consume('DIS19:v1:minute',p_subject_hash,60,60) r;
  v_minute_remaining:=v_remaining;
  IF NOT v_allowed THEN RETURN QUERY SELECT false,429,'MINUTE_LIMIT_EXCEEDED'::text,v_minute_remaining,NULL::integer,v_active,v_retry,NULL::text;RETURN;END IF;
  SELECT r.allowed,r.remaining,r.retry_after_seconds,r.observed_count,r.reset_at INTO v_allowed,v_remaining,v_retry,v_count,v_reset FROM aio_ops.rate_limit_consume('DIS19:v1:burst',p_subject_hash,12,10) r;
  v_burst_remaining:=v_remaining;
  IF NOT v_allowed THEN RETURN QUERY SELECT false,429,'BURST_LIMIT_EXCEEDED'::text,v_minute_remaining,v_burst_remaining,v_active,v_retry,NULL::text;RETURN;END IF;
  INSERT INTO aio_ops.inflight_leases(namespace,subject_hash,lease_id,acquired_at,expires_at) VALUES('DIS19:v1',p_subject_hash,p_lease_id,v_now,v_now+interval '30 seconds');
  RETURN QUERY SELECT true,200,'ALLOWED'::text,v_minute_remaining,v_burst_remaining,v_active+1,0,p_lease_id;
END $function$;

CREATE OR REPLACE FUNCTION aio_ops.dis19_rate_limit_release(p_subject_hash text,p_lease_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,aio_ops AS $function$
DECLARE v_deleted integer;
BEGIN
  IF p_subject_hash IS NULL OR btrim(p_subject_hash)='' OR p_lease_id IS NULL OR btrim(p_lease_id)='' THEN RETURN false;END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('DIS19:v1:'||p_subject_hash,0));
  DELETE FROM aio_ops.inflight_leases WHERE namespace='DIS19:v1' AND subject_hash=p_subject_hash AND lease_id=p_lease_id;
  GET DIAGNOSTICS v_deleted=ROW_COUNT;RETURN v_deleted=1;
END $function$;

CREATE OR REPLACE FUNCTION api_a2.dis19_rate_limit_acquire(p_lease_id text)
RETURNS TABLE(allowed boolean,status_code integer,reason text,minute_remaining integer,burst_remaining integer,inflight_count integer,retry_after_seconds integer,granted_lease_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,api_a2,aio_ops,auth AS $function$
DECLARE v_user_id uuid;v_subject_hash text;
BEGIN
  v_user_id:=auth.user_id();IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_SUBJECT_REQUIRED';END IF;
  v_subject_hash:=encode(sha256(convert_to(v_user_id::text,'UTF8')),'hex');
  RETURN QUERY SELECT * FROM aio_ops.dis19_rate_limit_acquire(v_subject_hash,p_lease_id);
END $function$;

CREATE OR REPLACE FUNCTION api_a2.dis19_rate_limit_release(p_lease_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,api_a2,aio_ops,auth AS $function$
DECLARE v_user_id uuid;v_subject_hash text;
BEGIN
  v_user_id:=auth.user_id();IF v_user_id IS NULL THEN RETURN false;END IF;
  v_subject_hash:=encode(sha256(convert_to(v_user_id::text,'UTF8')),'hex');
  RETURN aio_ops.dis19_rate_limit_release(v_subject_hash,p_lease_id);
END $function$;

REVOKE ALL ON SCHEMA aio_ops FROM PUBLIC;
REVOKE ALL ON TABLE aio_ops.rate_limit_buckets FROM PUBLIC;
REVOKE ALL ON TABLE aio_ops.inflight_leases FROM PUBLIC;
REVOKE ALL ON FUNCTION aio_ops.rate_limit_consume(text,text,integer,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION aio_ops.dis19_rate_limit_acquire(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION aio_ops.dis19_rate_limit_release(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION api_a2.dis19_rate_limit_acquire(text,text) FROM authenticated;
REVOKE ALL ON FUNCTION api_a2.dis19_rate_limit_release(text,text) FROM authenticated;
REVOKE ALL ON FUNCTION api_a2.dis19_rate_limit_acquire(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION api_a2.dis19_rate_limit_release(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api_a2.dis19_rate_limit_acquire(text) TO authenticated;
GRANT EXECUTE ON FUNCTION api_a2.dis19_rate_limit_release(text) TO authenticated;
