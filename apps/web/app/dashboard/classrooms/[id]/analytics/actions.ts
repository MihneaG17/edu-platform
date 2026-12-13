'use server'

import { fetchLaravelApi } from '../../../../../utils/api/server'

export type ClassroomAnalyticsKpis = {
  students_count: number
  active_students_count: number
  problems_count: number
  total_submissions: number
  acceptance_rate: number
  avg_score: number
  avg_attempts_to_accept: number | null
  avg_tutor_hints_per_problem: number
  self_correction_rate: number | null
  completed_analyses_count: number
}

export type WeaknessStat = {
  weakness: string
  occurrences: number
  affected_students_count: number
  affected_percentage: number
}

export type ErrorDistributionItem = {
  status: string
  label: string
  count: number
  percentage: number
}

export type ProblemStat = {
  id: string
  name: string
  difficulty: 'easy' | 'medium' | 'hard'
  max_score: number
  attempted_students_count: number
  solved_students_count: number
  pass_rate: number
  avg_attempts: number
  avg_duration_sec: number | null
  top_weaknesses: string[]
}

export type StudentAtRisk = {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  attempted_count: number
  solved_count: number
  avg_score: number
  low_independence_count: number
  top_weaknesses: string[]
  reasons: string[]
}

export type MatrixCell = {
  problem_id: string
  status: 'not_attempted' | 'accepted' | 'partial' | 'failed'
  best_score: number | null
  max_score: number
  attempts_count: number
  latest_submission_id: string | null
  has_analysis: boolean
  analysis_status: 'pending' | 'completed' | 'failed' | null
}

export type MatrixRow = {
  student: {
    id: string
    first_name: string | null
    last_name: string | null
    email: string | null
  }
  attempted_count: number
  solved_count: number
  avg_score: number | null
  cells: MatrixCell[]
}

export type ClassroomAnalyticsPayload = {
  classroom: {
    id: string
    name: string
    invite_code: string
  }
  kpis: ClassroomAnalyticsKpis
  top_weaknesses: WeaknessStat[]
  error_distribution: ErrorDistributionItem[]
  problem_stats: ProblemStat[]
  students_at_risk: StudentAtRisk[]
  matrix: {
    problems: Array<{
      id: string
      name: string
      difficulty: 'easy' | 'medium' | 'hard'
      max_score: number
    }>
    rows: MatrixRow[]
  }
  teaching_recommendations: {
    priority_weaknesses: WeaknessStat[]
    hardest_problems: ProblemStat[]
    ai_focus_highlights: string[]
  }
}

export type SubmissionAnalysisPayload = {
  submission: {
    id: string
    problem_id: string
    student_id: string
    source_code: string
    coding_language: string
    status: string
    score: number
    execution_time_ms: number | null
    memory_used_kb: number | null
    telemetry: Record<string, unknown>
    created_at: string
  }
  problem: {
    id: string
    name: string
    difficulty: string
    concept_tags: string[]
  }
  student: {
    id: string
    first_name: string | null
    last_name: string | null
    email: string | null
  } | null
  analysis: {
    submission_id: string
    status: 'pending' | 'completed' | 'failed'
    teacher_summary: string | null
    weaknesses: string[]
    independence_level: 'high' | 'medium' | 'low' | null
    self_correction_observed: boolean
    error_pattern: string | null
    recommended_focus: string | null
    created_at: string
  } | null
  tutor_session: {
    id: string
    hints_given_count: number
    created_at: string
  } | null
  tutor_messages: Array<{
    id: string
    sender: 'student' | 'tutor'
    content: string
    hint_level: number | null
    helpful: boolean | null
    created_at: string
  }>
}

export type StudentReportPayload = {
  classroom: {
    id: string
    name: string
  }
  student: {
    id: string
    first_name: string | null
    last_name: string | null
    email: string | null
    xp_points: number | null
    current_streak: number | null
  }
  summary: {
    total_problems: number
    attempted_problems: number
    solved_problems: number
    avg_score: number
    total_submissions: number
    total_hints_used: number
    self_correction_rate: number | null
  }
  weaknesses: Array<{
    weakness: string
    occurrences: number
  }>
  problem_history: Array<{
    problem_id: string
    problem_name: string
    difficulty: string
    status: 'not_attempted' | 'accepted' | 'partial' | 'failed'
    best_score: number | null
    max_score: number
    attempts_count: number
    latest_submission_id: string | null
    last_submitted_at: string | null
  }>
  recent_analyses: Array<{
    submission_id: string
    problem_id: string
    problem_name: string
    submission_status: string
    score: number
    teacher_summary: string | null
    weaknesses: string[]
    independence_level: 'high' | 'medium' | 'low' | null
    self_correction_observed: boolean
    error_pattern: string | null
    recommended_focus: string | null
    created_at: string
  }>
}

export async function getSubmissionAnalysis(
  submissionId: string
): Promise<{ ok: true; data: SubmissionAnalysisPayload } | { ok: false; error: string }> {
  try {
    const data = await fetchLaravelApi<SubmissionAnalysisPayload>(
      `/api/submissions/${submissionId}/analysis`
    )
    return { ok: true, data }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Nu s-a putut încărca analiza submisiei.',
    }
  }
}

export async function getStudentReport(
  classroomId: string,
  studentId: string
): Promise<{ ok: true; data: StudentReportPayload } | { ok: false; error: string }> {
  try {
    const data = await fetchLaravelApi<StudentReportPayload>(
      `/api/classrooms/${classroomId}/students/${studentId}/report`
    )
    return { ok: true, data }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Nu s-a putut încărca raportul elevului.',
    }
  }
}
