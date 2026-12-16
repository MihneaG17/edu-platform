import { redirect } from 'next/navigation'
import { createClient, getAuthUser } from '../../utils/supabase/server'
import AppNavbar from '../components/AppNavbar'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getAuthUser()

  if (!user) {
    redirect('/login')
  }

  const supabase = await createClient()
  const { data: profile } = await supabase
    .from('profiles')
    .select('first_name, last_name, email, role, xp_points, current_streak')
    .eq('id', user.id)
    .single()

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900">
      <AppNavbar
        user={{
          firstName: profile?.first_name ?? null,
          lastName: profile?.last_name ?? null,
          email: profile?.email ?? user.email ?? null,
          role: profile?.role ?? null,
          xpPoints: profile?.xp_points ?? null,
          currentStreak: profile?.current_streak ?? null,
        }}
      />
      {children}
    </div>
  )
}
