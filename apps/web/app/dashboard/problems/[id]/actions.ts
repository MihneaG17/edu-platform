'use server'

import { fetchLaravelApi } from '../../../../utils/api/server'

export type TestCaseResult = {
  test_number: number
  is_hidden: boolean
  status: 'passed' | 'wrong_answer' | 'time_limit_exceeded' | 'runtime_error'
  points_earned: number
  points_weight: number
  execution_time_ms: number
  input_data?: string
  expected_output?: string
  actual_output?: string
  error_output?: string
}

export type EvaluationResult = {
  status: 'accepted' | 'wrong_answer' | 'compilation_error' | 'time_limit_exceeded' | 'runtime_error'
  score: number
  max_score: number
  execution_time_ms: number
  compiler_output: string | null
  results: TestCaseResult[]
}

export type SubmissionRecord = {
  id: string
  problem_id: string
  student_id: string
  source_code: string
  coding_language: string
  status: string
  score: number
  execution_time_ms: number | null
  created_at: string
  student?: {
    id: string
    first_name: string | null
    last_name: string | null
    email: string | null
  }
}

export type TutorSessionRecord = {
  id: string
  problem_id: string
  student_id: string
  submission_id: string | null
  hints_given_count: number
  created_at: string
}

export type TutorMessageRecord = {
  id: string
  session_id: string
  sender: 'student' | 'tutor'
  content: string
  hint_level: 1 | 2 | 3 | null
  helpful: boolean | null
  created_at: string
}

export type GamificationResult = {
  xp_awarded: number
  total_xp: number
  current_streak: number
}

export type CustomRunResult = {
  status: 'ok' | 'compilation_error' | 'runtime_error' | 'time_limit_exceeded'
  execution_time_ms: number
  compiler_output: string | null
  stdout: string
  stderr: string
}

export type QuickRunResponse =
  | {
      ok: true
      mode: 'public_tests'
      evaluation: EvaluationResult
    }
  | {
      ok: true
      mode: 'custom'
      custom_result: CustomRunResult
    }
  | {
      ok: false
      error: string
    }

export type SubmitSolutionResponse =
  | {
      ok: true
      submission: SubmissionRecord
      evaluation: EvaluationResult
      gamification: GamificationResult | null
    }
  | {
      ok: false
      error: string
    }

export type SendTutorMessageResponse =
  | {
      ok: true
      session: TutorSessionRecord
      student_message: TutorMessageRecord
      tutor_message: TutorMessageRecord
    }
  | {
      ok: false
      error: string
    }

export type TutorFeedbackResponse =
  | {
      ok: true
      message: TutorMessageRecord
    }
  | {
      ok: false
      error: string
    }

function extractApiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) {
    return fallback
  }

  const match = error.message.match(/^Laravel API error \((\d+)\):\s*(.*)$/s)
  if (!match) {
    return error.message || fallback
  }

  const status = Number(match[1])
  const rawBody = match[2] ?? ''

  if (status === 429) {
    return 'Ai trimis prea multe mesaje într-un timp scurt. Așteaptă puțin și încearcă din nou.'
  }

  try {
    const parsed = JSON.parse(rawBody) as { message?: string }
    if (parsed.message) {
      return parsed.message
    }
  } catch {
    // Non-JSON error body
  }

  return error.message || fallback
}

export async function runQuickCode(
  problemId: string,
  payload: {
    source_code: string
    coding_language: 'cpp' | 'python'
    custom_input?: string | null
  }
): Promise<QuickRunResponse> {
  if (!payload.source_code.trim()) {
    return { ok: false, error: 'Scrie codul sursă înainte de a rula.' }
  }

  try {
    const data = await fetchLaravelApi<
      | { mode: 'public_tests'; evaluation: EvaluationResult }
      | { mode: 'custom'; custom_result: CustomRunResult }
    >(`/api/problems/${problemId}/run`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })

    if (data.mode === 'custom') {
      return { ok: true, mode: 'custom', custom_result: data.custom_result }
    }

    return { ok: true, mode: 'public_tests', evaluation: data.evaluation }
  } catch (error) {
    return {
      ok: false,
      error: extractApiErrorMessage(error, 'Eroare la rularea rapidă.'),
    }
  }
}

export async function submitSolution(
  problemId: string,
  payload: {
    source_code: string
    coding_language: string
    telemetry?: Record<string, unknown>
  }
): Promise<SubmitSolutionResponse> {
  if (!payload.source_code.trim()) {
    return { ok: false, error: 'Scrie codul sursă înainte să trimiți soluția.' }
  }

  try {
    const data = await fetchLaravelApi<{
      submission: SubmissionRecord
      evaluation: EvaluationResult
      gamification?: GamificationResult | null
    }>(`/api/problems/${problemId}/submissions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })

    return {
      ok: true,
      submission: data.submission,
      evaluation: data.evaluation,
      gamification: data.gamification ?? null,
    }
  } catch (error) {
    return {
      ok: false,
      error: extractApiErrorMessage(error, 'Eroare la evaluare.'),
    }
  }
}

export async function sendTutorMessage(
  problemId: string,
  payload: {
    message: string
    source_code: string
    coding_language: string
    last_evaluation_error: string | null
    requested_hint_level: 1 | 2 | 3
  }
): Promise<SendTutorMessageResponse> {
  if (!payload.message.trim()) {
    return { ok: false, error: 'Scrie o întrebare pentru Tutorul AI.' }
  }

  try {
    const data = await fetchLaravelApi<{
      session: TutorSessionRecord
      student_message: TutorMessageRecord
      tutor_message: TutorMessageRecord
    }>(`/api/problems/${problemId}/tutor/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })

    return {
      ok: true,
      session: data.session,
      student_message: data.student_message,
      tutor_message: data.tutor_message,
    }
  } catch (error) {
    return {
      ok: false,
      error: extractApiErrorMessage(error, 'Nu s-a putut contacta Tutorul AI.'),
    }
  }
}

export async function submitTutorFeedback(
  messageId: string,
  helpful: boolean
): Promise<TutorFeedbackResponse> {
  try {
    const data = await fetchLaravelApi<{
      message: TutorMessageRecord
    }>(`/api/tutor/messages/${messageId}/feedback`, {
      method: 'PATCH',
      body: JSON.stringify({ helpful }),
    })

    return {
      ok: true,
      message: data.message,
    }
  } catch (error) {
    return {
      ok: false,
      error: extractApiErrorMessage(error, 'Nu s-a putut salva feedback-ul.'),
    }
  }
}
