'use server'

import { createClient } from '../../utils/supabase/server'

export async function loginAction(payload: {
  email: string
  password: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = payload.email.trim()
  const password = payload.password.trim()

  if (!email || !password) {
    return { ok: false, error: 'Te rugăm să introduci email-ul și parola.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    return { ok: false, error: 'Email sau parolă incorectă.' }
  }

  return { ok: true }
}

export async function signoutAction(): Promise<{ ok: true }> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  return { ok: true }
}
