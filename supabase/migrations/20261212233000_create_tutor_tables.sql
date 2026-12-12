CREATE TABLE IF NOT EXISTS tutor_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id UUID NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  submission_id UUID NULL REFERENCES submissions(id) ON DELETE SET NULL,
  hints_given_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

CREATE TABLE IF NOT EXISTS tutor_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES tutor_sessions(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('student', 'tutor')),
  content TEXT NOT NULL,
  hint_level INTEGER CHECK (hint_level BETWEEN 1 AND 3),
  code_snapshot TEXT,
  error_context TEXT,
  helpful BOOLEAN,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

CREATE INDEX IF NOT EXISTS idx_tutor_sessions_problem_student
  ON tutor_sessions (problem_id, student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tutor_messages_session_created
  ON tutor_messages (session_id, created_at ASC);

ALTER TABLE tutor_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tutor_messages ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tutor_sessions'
      AND policyname = 'Allow full access to authenticated users'
  ) THEN
    CREATE POLICY "Allow full access to authenticated users"
      ON tutor_sessions FOR ALL USING (auth.role() = 'authenticated');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tutor_messages'
      AND policyname = 'Allow full access to authenticated users'
  ) THEN
    CREATE POLICY "Allow full access to authenticated users"
      ON tutor_messages FOR ALL USING (auth.role() = 'authenticated');
  END IF;
END $$;
