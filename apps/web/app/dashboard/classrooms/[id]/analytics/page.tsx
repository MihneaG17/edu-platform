import { redirect } from 'next/navigation'
import { getAuthUser } from '../../../../../utils/supabase/server'
import { fetchLaravelApi } from '../../../../../utils/api/server'
import AnalyticsDashboard from './AnalyticsDashboard'
import type { ClassroomAnalyticsPayload } from './actions'

export default async function ClassroomAnalyticsPage(props: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ assignment_id?: string; scope?: string }>
}) {
  const [{ id }, searchParams, user] = await Promise.all([
    props.params,
    props.searchParams,
    getAuthUser(),
  ])

  if (!user) {
    redirect('/login')
  }

  const query = new URLSearchParams()
  if (searchParams.assignment_id) {
    query.set('assignment_id', searchParams.assignment_id)
  } else if (searchParams.scope === 'custom') {
    query.set('scope', 'custom')
  }
  const qs = query.toString()

  let analytics: ClassroomAnalyticsPayload | null = null
  try {
    analytics = await fetchLaravelApi<ClassroomAnalyticsPayload>(
      `/api/classrooms/${id}/analytics${qs ? `?${qs}` : ''}`
    )
  } catch {
    redirect(
      '/dashboard?error=' +
        encodeURIComponent('Doar profesorul proprietar al clasei poate accesa analiza AI.')
    )
  }

  return <AnalyticsDashboard data={analytics} />
}
