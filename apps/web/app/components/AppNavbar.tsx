'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import ProfileMenu, { type ProfileMenuUser } from '../dashboard/ProfileMenu'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ThemeToggle'

export default function AppNavbar({ user }: { user: ProfileMenuUser }) {
  const pathname = usePathname()
  const isTeacher = user.role === 'teacher'

  const isDashboardActive = pathname === '/dashboard' || pathname.startsWith('/dashboard/classrooms') || pathname.startsWith('/dashboard/problems')
  const isCatalogActive = pathname === '/catalog' || pathname.startsWith('/catalog/')

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur-xs print:hidden">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <Link
              href="/dashboard"
              prefetch={false}
              className="text-base font-bold tracking-tight text-zinc-950 hover:text-zinc-700"
            >
              EduCode AI
            </Link>
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700 ring-1 ring-zinc-200">
              {isTeacher ? 'Profesor' : 'Elev'}
            </span>
          </div>

          <nav className="hidden items-center gap-1 sm:flex" aria-label="Navigare principală">
            <Link
              href="/dashboard"
              prefetch={false}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                isDashboardActive
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
              }`}
            >
              Dashboard
            </Link>
            <Link
              href="/catalog"
              prefetch={false}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                isCatalogActive
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
              }`}
            >
              Catalog Lecții &amp; Probleme
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <NotificationBell isTeacher={isTeacher} />
          <ProfileMenu user={user} />
        </div>
      </div>
    </header>
  )
}
