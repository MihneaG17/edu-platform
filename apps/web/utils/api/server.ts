import { createClient } from '../supabase/server'

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8000'

export async function fetchLaravelApi<T>(
    path: string,
    options: RequestInit = {}
): Promise<T> {
    const supabase = await createClient()
    const {
        data: { session },
    } = await supabase.auth.getSession()

    const headers = new Headers(options.headers)
    headers.set('Accept', 'application/json')

    if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json')
    }

    if (session?.access_token) {
        headers.set('Authorization', `Bearer ${session.access_token}`)
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
        cache: 'no-store',
    })

    if (!response.ok) {
        const errorBody = await response.text()
        throw new Error(`Laravel API error (${response.status}): ${errorBody}`)
    }

    return response.json() as Promise<T>
}