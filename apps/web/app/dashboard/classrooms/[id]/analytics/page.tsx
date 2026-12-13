import { redirect } from 'next/navigation'
import { getAuthUser } from '../../../../../utils/supabase/server'
import { fetchLaravelApi } from '../../../../../utils/api/server'
import AnalyticsDashboard from './AnalyticsDashboard'
import type { ClassroomAnalyticsPayload } from './actions'

export default async function ClassroomAnalyticsPage(props: {
  params: Promise<{ id: string }>
}) {
  const [{ id }, user] = await Promise.all([props.params, getAuthUser()])

  if (!user) {
    redirect('/login')
  }

  let analytics: ClassroomAnalyticsPayload | null = null
  try {
    analytics = await fetchLaravelApi<ClassroomAnalyticsPayload>(
      `/api/classrooms/${id}/analytics`
    )
  } catch {
    redirect(
      '/dashboard?error=' +
        encodeURIComponent('Doar profesorul proprietar al clasei poate accesa analiza AI.')
    )
  }

  return <AnalyticsDashboard data={analytics} />
}
