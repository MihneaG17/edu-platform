-- Gamification: track last active date for streak computation
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS last_active_date DATE;

-- Public Curriculum Catalog (PbInfo-style)
CREATE TABLE IF NOT EXISTS curriculum_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS curriculum_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grade_id UUID NOT NULL REFERENCES curriculum_grades(id) ON DELETE CASCADE,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS curriculum_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NOT NULL REFERENCES curriculum_chapters(id) ON DELETE CASCADE,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  content_markdown TEXT NOT NULL,
  concept_tags TEXT[] DEFAULT '{}'::text[],
  embedding vector(1536),
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

ALTER TABLE problems
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lesson_id UUID NULL REFERENCES curriculum_lessons(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_problems_public_lesson
  ON problems (is_public, lesson_id);

-- Study Materials semantic chunks (pgvector + HNSW)
CREATE TABLE IF NOT EXISTS classroom_material_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES classroom_materials(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  chunk_text TEXT NOT NULL,
  embedding vector(1536)
);

CREATE INDEX IF NOT EXISTS idx_classroom_material_chunks_material
  ON classroom_material_chunks (material_id, chunk_index);

CREATE INDEX IF NOT EXISTS idx_classroom_material_chunks_embedding
  ON classroom_material_chunks USING hnsw (embedding vector_cosine_ops);

-- Classroom Assignments (can mix public catalog problems & custom classroom problems)
CREATE TABLE IF NOT EXISTS assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  due_date TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

CREATE TABLE IF NOT EXISTS assignment_problems (
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  problem_id UUID NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (assignment_id, problem_id)
);

CREATE INDEX IF NOT EXISTS idx_assignments_classroom_due
  ON assignments (classroom_id, due_date);

-- Enable RLS + dev policies
ALTER TABLE curriculum_grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE curriculum_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE curriculum_lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE classroom_material_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignment_problems ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'curriculum_grades',
    'curriculum_chapters',
    'curriculum_lessons',
    'classroom_material_chunks',
    'assignments',
    'assignment_problems'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl
        AND policyname = 'Allow full access to authenticated users'
    ) THEN
      EXECUTE format(
        'CREATE POLICY "Allow full access to authenticated users" ON %I FOR ALL USING (auth.role() = ''authenticated'')',
        tbl
      );
    END IF;
  END LOOP;
END $$;
