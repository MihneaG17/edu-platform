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

export type SubmitSolutionResponse =
  | {
      ok: true
      submission: SubmissionRecord
      evaluation: EvaluationResult
    }
  | {
      ok: false
      error: string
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
    }>(`/api/problems/${problemId}/submissions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })

    return {
      ok: true,
      submission: data.submission,
      evaluation: data.evaluation,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Eroare la evaluare.'
    return {
      ok: false,
      error: message,
    }
  }
}
