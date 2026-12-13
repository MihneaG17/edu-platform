import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getAuthUser } from '../../../utils/supabase/server'
import { fetchLaravelApi } from '../../../utils/api/server'
import ProfileMenu from '../ProfileMenu'
import ProfileView from './ProfileView'
import type { FullProfile, ProfileStats } from './actions'

export default async function ProfilePage(props: {
  searchParams: Promise<{ edit?: string }>
}) {
  const [searchParams, user] = await Promise.all([props.searchParams, getAuthUser()])

  if (!user) {
    redirect('/login')
  }

  let data: { profile: FullProfile; stats: ProfileStats } | null = null
  try {
    data = await fetchLaravelApi<{ profile: FullProfile; stats: ProfileStats }>('/api/me')
  } catch {
    redirect('/dashboard?error=' + encodeURIComponent('Nu s-a putut încărca profilul.'))
  }

  const defaultEditing = searchParams.edit === '1' || searchParams.edit === 'true'

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="text-sm font-medium text-zinc-500 hover:text-black"
            >
              ← Înapoi la Dashboard
            </Link>
            <span className="text-sm font-bold tracking-tight text-zinc-900">Profilul meu</span>
          </div>

          <ProfileMenu
            user={{
              firstName: data.profile.first_name,
              lastName: data.profile.last_name,
              email: data.profile.email,
              role: data.profile.role,
              xpPoints: data.profile.xp_points,
              currentStreak: data.profile.current_streak,
            }}
          />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        <ProfileView
          initialProfile={data.profile}
          stats={data.stats}
          defaultEditing={defaultEditing}
        />
      </main>
    </div>
  )
}
