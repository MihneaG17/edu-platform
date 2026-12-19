import { cache } from 'react'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createClient() {
    const cookieStore = await cookies()

    return createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return cookieStore.getAll()
                },
                setAll(cookiesToSet) {
                    try {
                        cookiesToSet.forEach(({ name, value, options }) =>
                            cookieStore.set(name, value, options)
                        )
                    } catch {

                    }
                },
            },
        }
    )
}

export type AuthUser = {
    id: string
    email?: string
}

/**
 * Verify JWT locally via cached JWKS and memoize per-request across Server Components.
 */
export const getAuthUser = cache(async (): Promise<AuthUser | null> => {
    const cookieStore = await cookies()
    const hasSupabaseCookie = cookieStore
        .getAll()
        .some((cookie) => cookie.name.startsWith('sb-'))

    if (!hasSupabaseCookie) {
        return null
    }

    try {
        const supabase = await createClient()
        const { data, error } = await supabase.auth.getClaims()
        const claims = error ? null : data?.claims

        if (!claims?.sub) {
            return null
        }

        return {
            id: claims.sub,
            email: typeof claims.email === 'string' ? claims.email : undefined,
        }
    } catch {
        return null
    }
})