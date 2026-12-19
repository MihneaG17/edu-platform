'use server'

import { revalidatePath } from 'next/cache'
import { fetchLaravelApi } from '../../../../utils/api/server'

export type ProblemTestCaseInput = {
  input_data: string
  expected_output: string
  is_hidden: boolean
  points_weight: number
}

export type ProblemPayload = {
  name: string
  description: string
  difficulty: 'easy' | 'medium' | 'hard'
  time_limit_ms: number
  memory_limit_mb: number
  concept_tags: string[]
  test_cases: ProblemTestCaseInput[]
}

export type AssignmentRecord = {
  id: string
  classroom_id: string
  title: string
  description: string | null
  due_date: string | null
  is_overdue: boolean
  created_at: string | null
  assign_to_all: boolean
  assigned_students: Array<{
    id: string
    first_name: string | null
    last_name: string | null
    email: string | null
  }>
  students_progress?: Array<{
    id: string
    first_name: string | null
    last_name: string | null
    email: string | null
    solved_count: number
    total_problems: number
    completed: boolean
    submitted_late?: boolean
    completed_at?: string | null
    solved_problem_ids: string[]
    late_problem_ids?: string[]
  }>
  problems: Array<{
    id: string
    name: string
    difficulty: 'easy' | 'medium' | 'hard'
    is_public: boolean
    concept_tags: string[]
    solved: boolean
    solved_late?: boolean
  }>
  total_problems: number
  viewer_solved_count: number
  viewer_submitted_late?: boolean
  viewer_completed_at?: string | null
  completed_students_count: number
  late_completed_students_count?: number
  students_count: number
}

export type ClassroomMaterialRecord = {
  id: string
  classroom_id: string
  title: string
  content_text: string
  chunks_count?: number
  created_at: string
}

export type CatalogProblemOption = {
  id: string
  name: string
  difficulty: 'easy' | 'medium' | 'hard'
  lesson?: {
    slug: string
    title: string
    chapter?: string | null
    grade?: string | null
  } | null
}

function parseApiError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback
  const match = error.message.match(/^Laravel API error \(\d+\):\s*(.*)$/s)
  if (match?.[1]) {
    try {
      const parsed = JSON.parse(match[1]) as { message?: string }
      if (parsed.message) return parsed.message
    } catch {
      return error.message
    }
  }
  return error.message || fallback
}

export async function saveProblemAction(
  classroomId: string,
  problemId: string | null,
  payload: ProblemPayload
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (problemId) {
      await fetchLaravelApi(`/api/problems/${problemId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })
    } else {
      await fetchLaravelApi(`/api/classrooms/${classroomId}/problems`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    }

    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut salva problema.') }
  }
}

export async function deleteProblemAction(
  classroomId: string,
  problemId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fetchLaravelApi(`/api/problems/${problemId}`, { method: 'DELETE' })
    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut șterge problema.') }
  }
}

export async function createAssignmentAction(
  classroomId: string,
  payload: {
    title: string
    description: string
    due_date: string | null
    problem_ids: string[]
    assign_to_all: boolean
    student_ids: string[]
  }
): Promise<{ ok: true; assignments: AssignmentRecord[] } | { ok: false; error: string }> {
  try {
    await fetchLaravelApi(`/api/classrooms/${classroomId}/assignments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    const fresh = await fetchLaravelApi<{ assignments: AssignmentRecord[] }>(
      `/api/classrooms/${classroomId}/assignments`
    )
    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    return { ok: true, assignments: fresh.assignments }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut crea tema.') }
  }
}

export async function deleteAssignmentAction(
  classroomId: string,
  assignmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fetchLaravelApi(`/api/assignments/${assignmentId}`, { method: 'DELETE' })
    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut șterge tema.') }
  }
}

export type MaterialIndexingResult = {
  mode?: 'sync' | 'async'
  queued?: boolean
  chunks_created: number
  chunks_embedded: number
}

export async function createMaterialAction(
  classroomId: string,
  payload: FormData | { title: string; content_text: string }
): Promise<
  | { ok: true; material: ClassroomMaterialRecord; indexing: MaterialIndexingResult }
  | { ok: false; error: string }
> {
  try {
    const body = payload instanceof FormData ? payload : JSON.stringify(payload)
    const data = await fetchLaravelApi<{
      material: ClassroomMaterialRecord
      indexing: MaterialIndexingResult
    }>(`/api/classrooms/${classroomId}/materials`, {
      method: 'POST',
      body,
    })
    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    return { ok: true, material: data.material, indexing: data.indexing }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut încărca materialul.') }
  }
}

export async function deleteMaterialAction(
  classroomId: string,
  materialId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fetchLaravelApi(`/api/classrooms/${classroomId}/materials/${materialId}`, {
      method: 'DELETE',
    })
    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut șterge materialul.') }
  }
}

export async function deleteClassroomAction(
  classroomId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fetchLaravelApi(`/api/classrooms/${classroomId}`, {
      method: 'DELETE',
    })
    revalidatePath('/dashboard')
    return { ok: true }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut șterge clasa.') }
  }
}

export async function removeStudentAction(
  classroomId: string,
  studentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fetchLaravelApi(`/api/classrooms/${classroomId}/students/${studentId}`, {
      method: 'DELETE',
    })
    revalidatePath(`/dashboard/classrooms/${classroomId}`)
    revalidatePath('/dashboard')
    return { ok: true }
  } catch (error) {
    return { ok: false, error: parseApiError(error, 'Nu s-a putut exclude elevul din clasă.') }
  }
}
