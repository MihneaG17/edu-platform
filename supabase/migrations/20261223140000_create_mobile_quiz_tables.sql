-- ============================================================================
-- Mobile Companion (Step 1): Daily Micro-Learning Quizzes & Questions
-- Stores personalized daily quizzes generated from web AI session weaknesses.
-- Includes production-grade RLS policies aligned with 20261220140000.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.daily_quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  quiz_date DATE NOT NULL,
  coding_language TEXT NOT NULL DEFAULT 'cpp'
    CHECK (coding_language IN ('cpp', 'python')),
  target_weaknesses TEXT[] NOT NULL DEFAULT '{}'::text[],
  source_type TEXT NOT NULL DEFAULT 'ai_weaknesses'
    CHECK (source_type IN ('ai_weaknesses', 'classroom_concepts', 'catalog_fallback')),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  total_questions INTEGER NOT NULL DEFAULT 5 CHECK (total_questions > 0),
  xp_awarded INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
  completed_at TIMESTAMP WITH TIME ZONE NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
  CONSTRAINT uq_daily_quizzes_student_date UNIQUE (student_id, quiz_date)
);

CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.daily_quizzes(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0 CHECK (order_index >= 0),
  concept_tag TEXT NOT NULL,
  question_type TEXT NOT NULL
    CHECK (question_type IN ('multiple_choice', 'code_trace', 'find_bug')),
  question_text TEXT NOT NULL,
  code_snippet TEXT NULL,
  options JSONB NOT NULL
    CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4),
  correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  explanation TEXT NOT NULL,
  student_answer_index INTEGER NULL CHECK (student_answer_index BETWEEN 0 AND 3),
  answered_at TIMESTAMP WITH TIME ZONE NULL
);

CREATE INDEX IF NOT EXISTS idx_daily_quizzes_student_date
  ON public.daily_quizzes (student_id, quiz_date DESC);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz_order
  ON public.quiz_questions (quiz_id, order_index ASC);

-- ----------------------------------------------------------------------------
-- Row Level Security (Production-grade)
-- Note: Laravel API connects with the database owner / service role and
-- enforces student ownership, anti-cheat masking, and gamification rules.
-- ----------------------------------------------------------------------------
ALTER TABLE public.daily_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "daily_quizzes_select_own_teacher_or_admin" ON public.daily_quizzes;
DROP POLICY IF EXISTS "daily_quizzes_admin_write" ON public.daily_quizzes;
DROP POLICY IF EXISTS "quiz_questions_admin_only" ON public.quiz_questions;

-- Students can read their own quiz metadata; teachers can view enrolled students' progress.
CREATE POLICY "daily_quizzes_select_own_teacher_or_admin"
  ON public.daily_quizzes FOR SELECT
  USING (
    student_id = auth.uid()
    OR public.can_teacher_view_student(student_id)
    OR public.current_user_role() = 'admin'
  );

-- Direct PostgREST writes are blocked for students/teachers; writes go through Laravel API.
CREATE POLICY "daily_quizzes_admin_write"
  ON public.daily_quizzes FOR ALL
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- Anti-cheat: quiz_questions contains `correct_index` and `explanation`, so direct
-- PostgREST reads/writes are restricted to admin/service role; mobile reads safe
-- payloads exclusively through Laravel MobileQuizController.
CREATE POLICY "quiz_questions_admin_only"
  ON public.quiz_questions FOR ALL
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');
