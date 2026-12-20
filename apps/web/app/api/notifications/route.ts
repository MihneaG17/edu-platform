import { NextResponse } from 'next/server'
import { fetchLaravelApi } from '../../../utils/api/server'

export async function GET() {
  try {
    const data = await fetchLaravelApi<{
      unread_count: number
      notifications: unknown[]
    }>('/api/notifications')

    return NextResponse.json(data)
  } catch {
    return NextResponse.json({ unread_count: 0, notifications: [] })
  }
}
