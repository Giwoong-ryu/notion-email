-- Users 테이블
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  gmail_token TEXT,
  notion_access_token TEXT,
  notion_database_id TEXT,
  last_processed_internal_date TEXT DEFAULT '0',
  last_sync_status TEXT DEFAULT 'idle',
  last_sync_error TEXT,
  last_sync_at TIMESTAMPTZ,
  is_disconnected BOOLEAN DEFAULT FALSE,
  disconnection_reason TEXT,
  disconnected_at TIMESTAMPTZ,
  auth_error_count INT DEFAULT 0,
  auth_error_last_at TIMESTAMPTZ,
  terms_agreed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Processing Logs 테이블
CREATE TABLE IF NOT EXISTS processing_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  gmail_id TEXT NOT NULL,
  gmail_id_hash CHAR(64) NOT NULL,
  status TEXT DEFAULT 'success',
  retry_count INT DEFAULT 0,
  error_message TEXT,
  confidence DECIMAL(3,2),
  needs_review BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, gmail_id_hash)
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_sync_status ON users(last_sync_status);
CREATE INDEX IF NOT EXISTS idx_processing_logs_user_id ON processing_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_processing_logs_status ON processing_logs(status);
CREATE INDEX IF NOT EXISTS idx_processing_logs_processed_at ON processing_logs(processed_at);
CREATE INDEX IF NOT EXISTS idx_processing_logs_hash ON processing_logs(gmail_id_hash);

-- RLS 정책 활성화
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE processing_logs ENABLE ROW LEVEL SECURITY;

-- Users RLS 정책
CREATE POLICY "Users can read own data" ON users
  FOR SELECT USING (auth.uid()::text = id::text);

CREATE POLICY "Users can update own data" ON users
  FOR UPDATE USING (auth.uid()::text = id::text);

-- Processing Logs RLS 정책
CREATE POLICY "Users can read own logs" ON processing_logs
  FOR SELECT USING (user_id::text = auth.uid()::text);

CREATE POLICY "Users can insert own logs" ON processing_logs
  FOR INSERT WITH CHECK (user_id::text = auth.uid()::text);
