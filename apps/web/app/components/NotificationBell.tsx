'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AssignmentNotification, NotificationsPayload } from './notificationsAction'

const READ_NOTIFICATIONS_STORAGE_KEY = 'edu_read_notifications'

function loadReadIds(): string[] {
  try {
    const raw = window.localStorage.getItem(READ_NOTIFICATIONS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function saveReadIds(ids: string[]) {
  try {
    window.localStorage.setItem(READ_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(ids.slice(-200)))
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export default function NotificationBell({ isTeacher }: { isTeacher: boolean }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notifications, setNotifications] = useState<AssignmentNotification[]>([])
  const [readIds, setReadIds] = useState<string[]>([])
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setReadIds(loadReadIds())
  }, [])

  const visibleUnreadCount = useMemo(() => {
    const readSet = new Set(readIds)
    return notifications.filter((n) => !n.is_completed && !readSet.has(n.id)).length
  }, [notifications, readIds])

  const loadNotifications = useCallback(async () => {
    if (isTeacher) return
    setLoading(true)
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' })
      if (res.ok) {
        const data = (await res.json()) as NotificationsPayload
        setNotifications(data.notifications ?? [])
      }
    } catch {
      // Ignore transient notification fetch errors
    } finally {
      setLoading(false)
    }
  }, [isTeacher])

  useEffect(() => {
    if (isTeacher) return
    let active = true
    const timer = window.setTimeout(() => {
      void fetch('/api/notifications', { cache: 'no-store' })
        .then((res) => (res.ok ? (res.json() as Promise<NotificationsPayload>) : null))
        .then((data) => {
          if (!active || !data) return
          setNotifications(data.notifications ?? [])
        })
        .catch(() => {})
    }, 350)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [isTeacher])

  function markAllAsRead() {
    const merged = Array.from(new Set([...readIds, ...notifications.map((n) => n.id)]))
    setReadIds(merged)
    saveReadIds(merged)
  }

  function markOneAsRead(id: string) {
    if (readIds.includes(id)) return
    const next = [...readIds, id]
    setReadIds(next)
    saveReadIds(next)
  }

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

        {visibleUnreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {visibleUnreadCount > 9 ? '9+' : visibleUnreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-zinc-900">Notificări</h3>
              {visibleUnreadCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  {visibleUnreadCount} {visibleUnreadCount === 1 ? 'nouă' : 'noi'}
                </span>
              )}
            </div>
            {visibleUnreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="text-[11px] font-semibold text-zinc-600 transition-colors hover:text-zinc-950 hover:underline"
              >
                Marchează ca citite
              </button>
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
              notifications.map((n) => {
                const isUnread = !n.is_completed && !readIds.includes(n.id)
                return (
                  <Link
                    key={n.id}
                    href={`/dashboard/classrooms/${n.classroom_id}`}
                    onClick={() => {
                      markOneAsRead(n.id)
                      setOpen(false)
                    }}
                    className={`block px-4 py-3.5 transition-colors hover:bg-zinc-50 ${
                      isUnread ? 'bg-amber-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            n.is_completed
                              ? 'bg-emerald-500'
                              : isUnread
                                ? 'bg-amber-500'
                                : 'bg-zinc-300'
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
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
