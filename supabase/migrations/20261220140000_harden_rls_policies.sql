-- ============================================================================
-- Chapter 5.1: Production-grade Row Level Security (RLS) Policies
-- Replaces permissive `for dev` policies with strict role- and ownership-based
-- isolation while using SECURITY DEFINER helpers to prevent RLS recursion.
-- Note: Laravel API connects with the database owner / service role and
-- enforces business rules at the controller layer as defense-in-depth.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper functions (SECURITY DEFINER to avoid recursive RLS evaluation)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_classroom_teacher(p_classroom_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.classrooms
    WHERE id = p_classroom_id
      AND teacher_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_classroom_student(p_classroom_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.classroom_students
    WHERE classroom_id = p_classroom_id
      AND student_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_classroom_member(p_classroom_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_classroom_teacher(p_classroom_id)
      OR public.is_classroom_student(p_classroom_id);
$$;

CREATE OR REPLACE FUNCTION public.can_teacher_view_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.classroom_students cs
    JOIN public.classrooms c ON c.id = cs.classroom_id
    WHERE cs.student_id = p_student_id
      AND c.teacher_id = auth.uid()
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. Drop legacy permissive `for dev` policies
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'classrooms',
    'classroom_students',
    'classroom_materials',
    'classroom_material_chunks',
    'curriculum_grades',
    'curriculum_chapters',
    'curriculum_lessons',
    'problems',
    'test_cases',
    'assignments',
    'assignment_problems',
    'submissions',
    'tutor_sessions',
    'tutor_messages',
    'ai_session_analyses'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Allow full access to authenticated users" ON public.%I', tbl);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "dev_allow_all_assignment_students" ON public.assignment_students;

-- Ensure RLS is enabled on backend queue tables (no authenticated/anon access)
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.failed_jobs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. profiles
-- ----------------------------------------------------------------------------
CREATE POLICY "profiles_select_own_or_teacher_students"
  ON public.profiles FOR SELECT
  USING (
    id = auth.uid()
    OR public.can_teacher_view_student(id)
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "profiles_update_own_without_role_escalation"
  ON public.profiles FOR UPDATE
  USING (
    id = auth.uid()
    OR public.current_user_role() = 'admin'
  )
  WITH CHECK (
    (id = auth.uid() AND role = public.current_user_role())
    OR public.current_user_role() = 'admin'
  );

-- ----------------------------------------------------------------------------
-- 4. Public Curriculum Catalog (grades, chapters, lessons)
-- ----------------------------------------------------------------------------
CREATE POLICY "curriculum_grades_select_authenticated"
  ON public.curriculum_grades FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "curriculum_grades_admin_write"
  ON public.curriculum_grades FOR ALL
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

CREATE POLICY "curriculum_chapters_select_authenticated"
  ON public.curriculum_chapters FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "curriculum_chapters_admin_write"
  ON public.curriculum_chapters FOR ALL
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

CREATE POLICY "curriculum_lessons_select_authenticated"
  ON public.curriculum_lessons FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "curriculum_lessons_admin_write"
  ON public.curriculum_lessons FOR ALL
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- ----------------------------------------------------------------------------
-- 5. classrooms & classroom_students
-- ----------------------------------------------------------------------------
CREATE POLICY "classrooms_select_members"
  ON public.classrooms FOR SELECT
  USING (
    teacher_id = auth.uid()
    OR public.is_classroom_student(id)
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "classrooms_insert_teacher"
  ON public.classrooms FOR INSERT
  WITH CHECK (
    teacher_id = auth.uid()
    AND public.current_user_role() IN ('teacher', 'admin')
  );

CREATE POLICY "classrooms_update_owner"
  ON public.classrooms FOR UPDATE
  USING (teacher_id = auth.uid() OR public.current_user_role() = 'admin')
  WITH CHECK (teacher_id = auth.uid() OR public.current_user_role() = 'admin');

CREATE POLICY "classrooms_delete_owner"
  ON public.classrooms FOR DELETE
  USING (teacher_id = auth.uid() OR public.current_user_role() = 'admin');

CREATE POLICY "classroom_students_select_member"
  ON public.classroom_students FOR SELECT
  USING (
    student_id = auth.uid()
    OR public.is_classroom_teacher(classroom_id)
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "classroom_students_insert_self_student"
  ON public.classroom_students FOR INSERT
  WITH CHECK (
    student_id = auth.uid()
    AND public.current_user_role() = 'student'
  );

CREATE POLICY "classroom_students_delete_self_or_teacher"
  ON public.classroom_students FOR DELETE
  USING (
    student_id = auth.uid()
    OR public.is_classroom_teacher(classroom_id)
    OR public.current_user_role() = 'admin'
  );

-- ----------------------------------------------------------------------------
-- 6. classroom_materials & classroom_material_chunks
-- ----------------------------------------------------------------------------
CREATE POLICY "classroom_materials_select_members"
  ON public.classroom_materials FOR SELECT
  USING (
    public.is_classroom_member(classroom_id)
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "classroom_materials_write_owner_teacher"
  ON public.classroom_materials FOR ALL
  USING (
    public.is_classroom_teacher(classroom_id)
    OR public.current_user_role() = 'admin'
  )
  WITH CHECK (
    public.is_classroom_teacher(classroom_id)
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "classroom_material_chunks_select_members"
  ON public.classroom_material_chunks FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.classroom_materials m
      WHERE m.id = material_id
        AND public.is_classroom_member(m.classroom_id)
    )
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "classroom_material_chunks_write_owner_teacher"
  ON public.classroom_material_chunks FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.classroom_materials m
      WHERE m.id = material_id
        AND public.is_classroom_teacher(m.classroom_id)
    )
    OR public.current_user_role() = 'admin'
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.classroom_materials m
      WHERE m.id = material_id
        AND public.is_classroom_teacher(m.classroom_id)
    )
    OR public.current_user_role() = 'admin'
  );

-- ----------------------------------------------------------------------------
-- 7. problems & test_cases
-- ----------------------------------------------------------------------------
CREATE POLICY "problems_select_public_or_classroom_member"
  ON public.problems FOR SELECT
  USING (
    (is_public = true AND auth.role() = 'authenticated')
    OR (classroom_id IS NOT NULL AND public.is_classroom_member(classroom_id))
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "problems_write_classroom_owner"
  ON public.problems FOR ALL
  USING (
    (classroom_id IS NOT NULL AND public.is_classroom_teacher(classroom_id))
    OR public.current_user_role() = 'admin'
  )
  WITH CHECK (
    (classroom_id IS NOT NULL AND public.is_classroom_teacher(classroom_id))
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "test_cases_select_visible_or_owner_teacher"
  ON public.test_cases FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.problems p
      WHERE p.id = problem_id
        AND (
          (p.classroom_id IS NOT NULL AND public.is_classroom_teacher(p.classroom_id))
          OR (
            is_hidden = false
            AND (
              (p.is_public = true AND auth.role() = 'authenticated')
              OR (p.classroom_id IS NOT NULL AND public.is_classroom_student(p.classroom_id))
            )
          )
        )
    )
  );

CREATE POLICY "test_cases_write_classroom_owner"
  ON public.test_cases FOR ALL
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.problems p
      WHERE p.id = problem_id
        AND p.classroom_id IS NOT NULL
        AND public.is_classroom_teacher(p.classroom_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.problems p
      WHERE p.id = problem_id
        AND p.classroom_id IS NOT NULL
        AND public.is_classroom_teacher(p.classroom_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 8. assignments, assignment_problems, assignment_students
-- ----------------------------------------------------------------------------
CREATE POLICY "assignments_select_teacher_or_assigned_student"
  ON public.assignments FOR SELECT
  USING (
    public.is_classroom_teacher(classroom_id)
    OR public.current_user_role() = 'admin'
    OR (
      public.is_classroom_student(classroom_id)
      AND (
        assign_to_all = true
        OR EXISTS (
          SELECT 1
          FROM public.assignment_students ast
          WHERE ast.assignment_id = id
            AND ast.student_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "assignments_write_owner_teacher"
  ON public.assignments FOR ALL
  USING (
    public.is_classroom_teacher(classroom_id)
    OR public.current_user_role() = 'admin'
  )
  WITH CHECK (
    public.is_classroom_teacher(classroom_id)
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "assignment_problems_select_members"
  ON public.assignment_problems FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.id = assignment_id
        AND public.is_classroom_member(a.classroom_id)
    )
  );

CREATE POLICY "assignment_problems_write_owner_teacher"
  ON public.assignment_problems FOR ALL
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.id = assignment_id
        AND public.is_classroom_teacher(a.classroom_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.id = assignment_id
        AND public.is_classroom_teacher(a.classroom_id)
    )
  );

CREATE POLICY "assignment_students_select_self_or_teacher"
  ON public.assignment_students FOR SELECT
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.id = assignment_id
        AND public.is_classroom_teacher(a.classroom_id)
    )
  );

CREATE POLICY "assignment_students_write_owner_teacher"
  ON public.assignment_students FOR ALL
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.id = assignment_id
        AND public.is_classroom_teacher(a.classroom_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.id = assignment_id
        AND public.is_classroom_teacher(a.classroom_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 9. submissions
-- ----------------------------------------------------------------------------
CREATE POLICY "submissions_select_own_or_teacher"
  ON public.submissions FOR SELECT
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR public.can_teacher_view_student(student_id)
  );

CREATE POLICY "submissions_insert_own"
  ON public.submissions FOR INSERT
  WITH CHECK (student_id = auth.uid());

CREATE POLICY "submissions_admin_modify"
  ON public.submissions FOR UPDATE
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

CREATE POLICY "submissions_admin_delete"
  ON public.submissions FOR DELETE
  USING (public.current_user_role() = 'admin');

-- ----------------------------------------------------------------------------
-- 10. tutor_sessions & tutor_messages
-- ----------------------------------------------------------------------------
CREATE POLICY "tutor_sessions_select_own_or_teacher"
  ON public.tutor_sessions FOR SELECT
  USING (
    student_id = auth.uid()
    OR public.can_teacher_view_student(student_id)
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY "tutor_sessions_insert_own"
  ON public.tutor_sessions FOR INSERT
  WITH CHECK (student_id = auth.uid());

CREATE POLICY "tutor_sessions_update_own"
  ON public.tutor_sessions FOR UPDATE
  USING (student_id = auth.uid() OR public.current_user_role() = 'admin')
  WITH CHECK (student_id = auth.uid() OR public.current_user_role() = 'admin');

CREATE POLICY "tutor_messages_select_own_or_teacher"
  ON public.tutor_messages FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.tutor_sessions ts
      WHERE ts.id = session_id
        AND (ts.student_id = auth.uid() OR public.can_teacher_view_student(ts.student_id))
    )
  );

CREATE POLICY "tutor_messages_insert_own"
  ON public.tutor_messages FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.tutor_sessions ts
      WHERE ts.id = session_id
        AND ts.student_id = auth.uid()
    )
  );

CREATE POLICY "tutor_messages_update_own_feedback"
  ON public.tutor_messages FOR UPDATE
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.tutor_sessions ts
      WHERE ts.id = session_id
        AND ts.student_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 11. ai_session_analyses (internal teacher summaries — hidden from students)
-- ----------------------------------------------------------------------------
CREATE POLICY "ai_session_analyses_select_teacher_or_admin"
  ON public.ai_session_analyses FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.submissions s
      WHERE s.id = submission_id
        AND public.can_teacher_view_student(s.student_id)
    )
  );

CREATE POLICY "ai_session_analyses_admin_write"
  ON public.ai_session_analyses FOR ALL
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');
