-- Step 5 (Chapter 3): Extended ai_session_analyses columns + Laravel Queue tables (database driver)

ALTER TABLE ai_session_analyses
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS independence_level TEXT,
  ADD COLUMN IF NOT EXISTS self_correction_observed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS error_pattern TEXT,
  ADD COLUMN IF NOT EXISTS recommended_focus TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ai_session_analyses_status_check'
  ) THEN
    ALTER TABLE ai_session_analyses
      ADD CONSTRAINT ai_session_analyses_status_check
      CHECK (status IN ('pending', 'completed', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ai_session_analyses_independence_level_check'
  ) THEN
    ALTER TABLE ai_session_analyses
      ADD CONSTRAINT ai_session_analyses_independence_level_check
      CHECK (independence_level IS NULL OR independence_level IN ('high', 'medium', 'low'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ai_session_analyses_status
  ON ai_session_analyses (status);

-- Laravel Queue tables (matches database/migrations/0001_01_01_000002_create_jobs_table.php)
CREATE TABLE IF NOT EXISTS jobs (
  id BIGSERIAL PRIMARY KEY,
  queue VARCHAR(255) NOT NULL,
  payload TEXT NOT NULL,
  attempts SMALLINT NOT NULL,
  reserved_at INTEGER NULL,
  available_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS jobs_queue_index ON jobs (queue);

CREATE TABLE IF NOT EXISTS job_batches (
  id VARCHAR(255) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  total_jobs INTEGER NOT NULL,
  pending_jobs INTEGER NOT NULL,
  failed_jobs INTEGER NOT NULL,
  failed_job_ids TEXT NOT NULL,
  options TEXT NULL,
  cancelled_at INTEGER NULL,
  created_at INTEGER NOT NULL,
  finished_at INTEGER NULL
);

CREATE TABLE IF NOT EXISTS failed_jobs (
  id BIGSERIAL PRIMARY KEY,
  uuid VARCHAR(255) UNIQUE NOT NULL,
  connection TEXT NOT NULL,
  queue TEXT NOT NULL,
  payload TEXT NOT NULL,
  exception TEXT NOT NULL,
  failed_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS failed_jobs_connection_queue_failed_at_index
  ON failed_jobs (connection, queue, failed_at);
