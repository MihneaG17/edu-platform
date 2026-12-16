'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getNotificationsAction,
  type AssignmentNotification,
} from './notificationsAction'

export default function NotificationBell({ isTeacher }: { isTeacher: boolean }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifications, setNotifications] = useState<AssignmentNotification[]>([])
  const containerRef = useRef<HTMLDivElement | null>(null)

  const loadNotifications = useCallback(async () => {
    if (isTeacher) return
    setLoading(true)
    const data = await getNotificationsAction()
    setUnreadCount(data.unread_count)
    setNotifications(data.notifications)
    setLoading(false)
  }, [isTeacher])

  useEffect(() => {
    if (isTeacher) return
    let active = true
    void getNotificationsAction().then((data) => {
      if (!active) return
      setUnreadCount(data.unread_count)
      setNotifications(data.notifications)
    })
    return () => {
      active = false
    }
  }, [isTeacher, pathname])

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function handleToggle() {
    const next = !open
    setOpen(next)
    if (next && !isTeacher) {
      void loadNotifications()
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notificări"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          className="h-4 w-4"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
          />
        </svg>

        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
            <h3 className="text-sm font-bold text-zinc-900">Notificări</h3>
            {unreadCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                {unreadCount} {unreadCount === 1 ? 'temă netrimisă' : 'teme netrimise'}
              </span>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-zinc-100">
            {isTeacher ? (
              <div className="px-4 py-8 text-center text-xs text-zinc-500">
                Nu ai notificări noi momentan.
              </div>
            ) : loading && notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-zinc-400">
                Se încarcă notificările...
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-zinc-500">
                Nu ai nicio temă atribuită momentan.
              </div>
            ) : (
              notifications.map((n) => (
                <Link
                  key={n.id}
                  href={`/dashboard/classrooms/${n.classroom_id}`}
                  onClick={() => setOpen(false)}
                  className={`block px-4 py-3.5 transition-colors hover:bg-zinc-50 ${
                    !n.is_completed ? 'bg-amber-50/40' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          n.is_completed ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-zinc-900">
                          Temă nouă: {n.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                          {n.classroom_name}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        n.is_completed
                          ? 'bg-emerald-100 text-emerald-800'
                          : n.is_overdue
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {n.is_completed
                        ? 'Finalizată ✓'
                        : n.is_overdue
                          ? 'Termen depășit'
                          : 'Netrimisă'}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between pl-4.5 text-[11px] text-zinc-500">
                    <span>
                      Progres:{' '}
                      <strong className="text-zinc-700">
                        {n.solved_count}/{n.total_problems}
                      </strong>{' '}
                      probleme
                    </span>
                    {n.due_date && (
                      <span>
                        Termen: {new Date(n.due_date).toLocaleDateString('ro-RO')}
                      </span>
                    )}
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
