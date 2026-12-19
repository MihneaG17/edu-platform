import { cache } from 'react'
import { createClient } from '../supabase/server'

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8000'

const getAccessToken = cache(async (): Promise<string | null> => {
    const supabase = await createClient()
    const {
        data: { session },
    } = await supabase.auth.getSession()

    return session?.access_token ?? null
})

export async function fetchLaravelApi<T>(
    path: string,
    options: RequestInit = {}
): Promise<T> {
    const accessToken = await getAccessToken()

    const headers = new Headers(options.headers)
    headers.set('Accept', 'application/json')

    if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json')
    }

    if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`)
    }

    const method = (options.method ?? 'GET').toUpperCase()
    const timeoutMs = method === 'GET' ? 15_000 : 45_000

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
        cache: 'no-store',
        signal: options.signal ?? AbortSignal.timeout(timeoutMs),
    })

    if (!response.ok) {
        const errorBody = await response.text()
        throw new Error(`Laravel API error (${response.status}): ${errorBody}`)
    }

    return response.json() as Promise<T>
}