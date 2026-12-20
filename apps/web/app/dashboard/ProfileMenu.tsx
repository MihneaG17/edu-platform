'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { signoutAction } from '../login/actions'

export type ProfileMenuUser = {
  firstName: string | null
  lastName: string | null
  email: string | null
  role: string | null
  xpPoints?: number | null
  currentStreak?: number | null
}

function getInitials(firstName: string | null, lastName: string | null, email: string | null): string {
  const parts = [firstName, lastName]
    .map((p) => p?.trim() ?? '')
    .filter(Boolean)

  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase()
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase()
  }
  if (email) {
    return email.slice(0, 2).toUpperCase()
  }
  return 'U'
}

export default function ProfileMenu({ user }: { user: ProfileMenuUser }) {
  const [open, setOpen] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  async function handleSignout() {
    if (isSigningOut) return
    setIsSigningOut(true)
    try {
      await signoutAction()
    } finally {
      window.location.assign('/login')
    }
  }

  const isTeacher = user.role === 'teacher'
  const fullName =
    [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
    user.email ||
    'Utilizator'
  const initials = getInitials(user.firstName, user.lastName, user.email)

  useEffect(() => {
    if (!open) return

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Meniu profil"
        className="flex items-center gap-2 rounded-full border border-zinc-200 bg-white py-1 pl-1 pr-2.5 text-sm transition-colors hover:border-zinc-300 hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold text-white">
          {initials}
        </span>
        <span className="hidden max-w-[140px] truncate text-xs font-medium text-zinc-700 sm:inline">
          {fullName}
        </span>
        <svg
          className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg ring-1 ring-black/5"
        >
          {/* Sumar profil */}
          <div className="border-b border-zinc-100 bg-zinc-50/70 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-zinc-900">{fullName}</p>
              <span className="shrink-0 rounded-full bg-zinc-200/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                {isTeacher ? 'Profesor' : 'Elev'}
              </span>
            </div>
            {user.email && (
              <p className="mt-0.5 truncate text-xs text-zinc-500">{user.email}</p>
            )}
            {!isTeacher && (user.xpPoints != null || user.currentStreak != null) && (
              <div className="mt-2 flex items-center gap-2 text-[11px] text-zinc-600">
                <span className="rounded bg-white px-2 py-0.5 font-medium ring-1 ring-zinc-200">
                  {user.xpPoints ?? 0} XP
                </span>
                <span className="rounded bg-white px-2 py-0.5 font-medium ring-1 ring-zinc-200">
                  {user.currentStreak ?? 0} zile streak
                </span>
              </div>
            )}
          </div>

          {/* Actiuni */}
          <div className="p-1.5">
            <Link
              href="/dashboard/profile"
              prefetch={false}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
            >
              <svg className="h-4 w-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              Vezi profilul
            </Link>

            <Link
              href="/dashboard/profile?edit=1"
              prefetch={false}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
            >
              <svg className="h-4 w-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              Editează profilul
            </Link>

            <Link
              href="/dashboard"
              prefetch={false}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
            >
              <svg className="h-4 w-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
              </svg>
              Dashboard
            </Link>

            <Link
              href="/catalog"
              prefetch={false}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
            >
              <svg className="h-4 w-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 19.5A2.5 2.5 0 016.5 17H20" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
              </svg>
              Catalog Lecții &amp; Probleme
            </Link>
          </div>

          <div className="border-t border-zinc-100 p-1.5">
            <button
              type="button"
              role="menuitem"
              disabled={isSigningOut}
              onClick={() => void handleSignout()}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60"
            >
              <svg className="h-4 w-4 text-rose-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              {isSigningOut ? 'Se deconectează...' : 'Deconectare'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
