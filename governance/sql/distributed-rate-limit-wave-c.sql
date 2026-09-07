-- Governance Promotion Blocker Closure Wave C
-- Distributed rate-limit backend contract. Validate only on isolated Neon branches.
-- Do not apply to Production without explicit promotion authorization.

CREATE SCHEMA IF NOT EXISTS aio_ops;

CREATE TABLE IF NOT EXISTS aio_ops.rate_limit_buckets (
  namespace text NOT NULL,
  subject_hash text NOT NULL,
  window_start timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (namespace, subject_hash, window_start)
);

CREATE INDEX IF NOT EXISTS rate_limit_buckets_expires_at_idx
  ON aio_ops.rate_limit_buckets (expires_at);

CREATE OR REPLACE FUNCTION aio_ops.rate_limit_consume(
  p_namespace text,
  p_subject_hash text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE(
  allowed boolean,
  remaining integer,
  retry_after_seconds integer,
  observed_count integer,
  reset_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, aio_ops
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_reset_at timestamptz;
  v_count integer;
BEGIN
  IF p_namespace IS NULL OR btrim(p_namespace) = '' THEN
    RAISE EXCEPTION 'RATE_LIMIT_NAMESPACE_REQUIRED';
  END IF;
  IF p_subject_hash IS NULL OR btrim(p_subject_hash) = '' THEN
    RAISE EXCEPTION 'RATE_LIMIT_SUBJECT_REQUIRED';
  END IF;
  IF p_limit < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'RATE_LIMIT_CONTRACT_INVALID';
  END IF;

  v_window_start := to_timestamp(
    floor(extract(epoch FROM v_now) / p_window_seconds) * p_window_seconds
  );
  v_reset_at := v_window_start + make_interval(secs => p_window_seconds);

  INSERT INTO aio_ops.rate_limit_buckets AS b(
    namespace, subject_hash, window_start, expires_at, request_count
  )
  VALUES (
    p_namespace, p_subject_hash, v_window_start,
    v_reset_at + make_interval(secs => p_window_seconds), 1
  )
  ON CONFLICT (namespace, subject_hash, window_start)
  DO UPDATE SET
    request_count = b.request_count + 1,
    expires_at = EXCLUDED.expires_at
  RETURNING request_count INTO v_count;

  RETURN QUERY SELECT
    v_count <= p_limit,
    greatest(0, p_limit - v_count),
    greatest(1, ceil(extract(epoch FROM (v_reset_at - v_now)))::integer),
    v_count,
    v_reset_at;
END
$function$;

CREATE OR REPLACE FUNCTION aio_ops.rate_limit_gc(p_batch integer DEFAULT 5000)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, aio_ops
AS $function$
DECLARE
  v_deleted integer;
BEGIN
  WITH doomed AS (
    SELECT namespace, subject_hash, window_start
    FROM aio_ops.rate_limit_buckets
    WHERE expires_at < clock_timestamp()
    ORDER BY expires_at
    LIMIT greatest(1, least(p_batch, 50000))
  )
  DELETE FROM aio_ops.rate_limit_buckets b
  USING doomed d
  WHERE b.namespace = d.namespace
    AND b.subject_hash = d.subject_hash
    AND b.window_start = d.window_start;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END
$function$;

REVOKE ALL ON SCHEMA aio_ops FROM PUBLIC;
REVOKE ALL ON TABLE aio_ops.rate_limit_buckets FROM PUBLIC;
REVOKE ALL ON FUNCTION aio_ops.rate_limit_consume(text,text,integer,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION aio_ops.rate_limit_gc(integer) FROM PUBLIC;

-- Expected validation contract on an isolated branch:
-- 1st independent call: allowed=true, observed_count=1
-- 2nd independent call: allowed=true, observed_count=2
-- 3rd independent call: allowed=false, observed_count=3
-- A distinct subject must begin at observed_count=1.
