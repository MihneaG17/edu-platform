'use server'

import { revalidatePath } from 'next/cache'
import { fetchLaravelApi } from '../../../utils/api/server'

export type FullProfile = {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  role: 'student' | 'teacher' | 'admin'
  xp_points: number | null
  current_streak: number | null
  bio: string | null
  school: string | null
  grade_level: string | null
  preferred_language: 'cpp' | 'python' | null
  github_url: string | null
  created_at: string | null
}

export type ProfileStats = {
  classrooms_count: number
  problems_created_count: number
  solved_problems_count: number
  total_submissions_count: number
}

export type UpdateProfileResponse =
  | { ok: true; profile: FullProfile }
  | { ok: false; error: string }

export async function updateProfile(payload: {
  first_name: string
  last_name: string
  bio: string
  school: string
  grade_level: string
  preferred_language: 'cpp' | 'python'
  github_url: string
}): Promise<UpdateProfileResponse> {
  if (!payload.first_name.trim() || !payload.last_name.trim()) {
    return { ok: false, error: 'Prenumele și numele sunt obligatorii.' }
  }

  try {
    const data = await fetchLaravelApi<{ profile: FullProfile }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({
        first_name: payload.first_name.trim(),
        last_name: payload.last_name.trim(),
        bio: payload.bio.trim() || null,
        school: payload.school.trim() || null,
        grade_level: payload.grade_level.trim() || null,
        preferred_language: payload.preferred_language,
        github_url: payload.github_url.trim() || null,
      }),
    })

    revalidatePath('/dashboard', 'layout')
    return { ok: true, profile: data.profile }
  } catch (error) {
    let message = 'Nu s-a putut actualiza profilul.'
    if (error instanceof Error) {
      const match = error.message.match(/^Laravel API error \(\d+\):\s*(.*)$/s)
      if (match?.[1]) {
        try {
          const parsed = JSON.parse(match[1]) as { message?: string }
          if (parsed.message) {
            message = parsed.message
          }
        } catch {
          message = error.message
        }
      } else {
        message = error.message
      }
    }

    return { ok: false, error: message }
  }
}
