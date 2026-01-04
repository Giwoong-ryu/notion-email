-- Dead Letter Queue RPC 함수
CREATE OR REPLACE FUNCTION upsert_retry_failed(
  target_user_id UUID,
  target_gmail_id TEXT,
  target_hash TEXT,
  err_msg TEXT DEFAULT NULL
) RETURNS VOID
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO processing_logs(user_id, gmail_id, gmail_id_hash, status, retry_count, error_message)
  VALUES (target_user_id, target_gmail_id, target_hash, 'failed', 1, err_msg)
  ON CONFLICT (user_id, gmail_id_hash)
  DO UPDATE SET
    retry_count = CASE
      WHEN processing_logs.status = 'dead' THEN processing_logs.retry_count
      ELSE processing_logs.retry_count + 1
    END,
    status = CASE
      WHEN processing_logs.status = 'dead' THEN 'dead'
      WHEN processing_logs.retry_count + 1 >= 3 THEN 'dead'
      ELSE 'failed'
    END,
    error_message = CASE
      WHEN processing_logs.status = 'dead' THEN processing_logs.error_message
      ELSE EXCLUDED.error_message
    END,
    processed_at = CASE
      WHEN processing_logs.status = 'dead' THEN processing_logs.processed_at
      ELSE NOW()
    END;
END;
$$ LANGUAGE plpgsql;

-- 권한 설정
REVOKE EXECUTE ON FUNCTION upsert_retry_failed(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION upsert_retry_failed(UUID, TEXT, TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION upsert_retry_failed(UUID, TEXT, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION upsert_retry_failed(UUID, TEXT, TEXT, TEXT) TO service_role;

-- Auth Error Stats RPC 함수
CREATE OR REPLACE FUNCTION update_auth_error_stats(target_user_id UUID)
RETURNS INT
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_count INT;
  last_time TIMESTAMPTZ;
  new_count INT;
BEGIN
  SELECT auth_error_count, auth_error_last_at INTO current_count, last_time
  FROM users WHERE id = target_user_id;

  IF last_time IS NULL OR last_time < NOW() - INTERVAL '24 hours' THEN
    new_count := 1;
  ELSE
    new_count := COALESCE(current_count, 0) + 1;
  END IF;

  UPDATE users
  SET auth_error_count = new_count, auth_error_last_at = NOW()
  WHERE id = target_user_id;

  RETURN new_count;
END;
$$ LANGUAGE plpgsql;

-- 권한 설정
REVOKE EXECUTE ON FUNCTION update_auth_error_stats(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION update_auth_error_stats(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION update_auth_error_stats(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION update_auth_error_stats(UUID) TO service_role;
