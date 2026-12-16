-- ============================================================================
-- Targeted Assignments: allow teachers to assign an assignment to all
-- students in a classroom OR to a specific subset of enrolled students.
-- ============================================================================

ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS assign_to_all BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.assignment_students (
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (assignment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_assignment_students_student_id
  ON public.assignment_students(student_id);

ALTER TABLE public.assignment_students ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'assignment_students'
      AND policyname = 'dev_allow_all_assignment_students'
  ) THEN
    CREATE POLICY "dev_allow_all_assignment_students"
      ON public.assignment_students
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;
