'use server'

import { fetchLaravelApi } from '../../utils/api/server'

export type AssignmentNotification = {
  id: string
  type: 'assignment_assigned'
  classroom_id: string
  classroom_name: string
  title: string
  due_date: string | null
  is_overdue: boolean
  created_at: string | null
  total_problems: number
  solved_count: number
  is_completed: boolean
}

export type NotificationsPayload = {
  unread_count: number
  notifications: AssignmentNotification[]
}

export async function getNotificationsAction(): Promise<NotificationsPayload> {
  try {
    return await fetchLaravelApi<NotificationsPayload>('/api/notifications')
  } catch {
    return { unread_count: 0, notifications: [] }
  }
}
