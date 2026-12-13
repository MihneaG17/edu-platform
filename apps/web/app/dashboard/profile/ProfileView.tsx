'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { updateProfile, type FullProfile, type ProfileStats } from './actions'

const GRADE_OPTIONS = [
  '',
  'Clasa a IX-a',
  'Clasa a X-a',
  'Clasa a XI-a',
  'Clasa a XII-a',
  'Facultate',
  'Altul',
]

const LANGUAGE_LABELS: Record<string, string> = {
  cpp: 'C++ 17 (GCC 14)',
  python: 'Python 3',
}

function getInitials(profile: FullProfile): string {
  const parts = [profile.first_name, profile.last_name]
    .map((p) => p?.trim() ?? '')
    .filter(Boolean)

  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase()
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase()
  }
  return (profile.email ?? 'U').slice(0, 2).toUpperCase()
}

export default function ProfileView({
  initialProfile,
  stats,
  defaultEditing,
}: {
  initialProfile: FullProfile
  stats: ProfileStats
  defaultEditing: boolean
}) {
  const router = useRouter()
  const [profile, setProfile] = useState<FullProfile>(initialProfile)
  const [isEditing, setIsEditing] = useState<boolean>(defaultEditing)

  const [firstName, setFirstName] = useState(initialProfile.first_name ?? '')
  const [lastName, setLastName] = useState(initialProfile.last_name ?? '')
  const [bio, setBio] = useState(initialProfile.bio ?? '')
  const [school, setSchool] = useState(initialProfile.school ?? '')
  const [gradeLevel, setGradeLevel] = useState(initialProfile.grade_level ?? '')
  const [preferredLanguage, setPreferredLanguage] = useState<'cpp' | 'python'>(
    initialProfile.preferred_language === 'python' ? 'python' : 'cpp'
  )
  const [githubUrl, setGithubUrl] = useState(initialProfile.github_url ?? '')

  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (!success) return
    const timer = window.setTimeout(() => setSuccess(null), 4000)
    return () => window.clearTimeout(timer)
  }, [success])

  useEffect(() => {
    setIsEditing(defaultEditing)
    if (defaultEditing) {
      setFirstName(profile.first_name ?? '')
      setLastName(profile.last_name ?? '')
      setBio(profile.bio ?? '')
      setSchool(profile.school ?? '')
      setGradeLevel(profile.grade_level ?? '')
      setPreferredLanguage(profile.preferred_language === 'python' ? 'python' : 'cpp')
      setGithubUrl(profile.github_url ?? '')
      setError(null)
      setSuccess(null)
    }
  }, [defaultEditing, profile])

  const isTeacher = profile.role === 'teacher'
  const fullName =
    [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim() ||
    profile.email ||
    'Utilizator'

  function handleStartEdit() {
    setFirstName(profile.first_name ?? '')
    setLastName(profile.last_name ?? '')
    setBio(profile.bio ?? '')
    setSchool(profile.school ?? '')
    setGradeLevel(profile.grade_level ?? '')
    setPreferredLanguage(profile.preferred_language === 'python' ? 'python' : 'cpp')
    setGithubUrl(profile.github_url ?? '')
    setError(null)
    setSuccess(null)
    setIsEditing(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setIsSaving(true)
    setError(null)
    setSuccess(null)

    const result = await updateProfile({
      first_name: firstName,
      last_name: lastName,
      bio,
      school,
      grade_level: gradeLevel,
      preferred_language: preferredLanguage,
      github_url: githubUrl,
    })

    setIsSaving(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    setProfile(result.profile)
    setIsEditing(false)
    setSuccess('Modificările au fost salvate cu succes.')
    if (defaultEditing) {
      router.replace('/dashboard/profile')
    }
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {success && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-medium text-white shadow-lg ring-1 ring-emerald-700/20"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
              clipRule="evenodd"
            />
          </svg>
          <span>{success}</span>
          <button
            type="button"
            onClick={() => setSuccess(null)}
            aria-label="Închide notificarea"
            className="ml-1 rounded p-0.5 text-emerald-100 transition-colors hover:bg-emerald-700 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Card principal profil */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xl font-bold text-white">
              {getInitials(profile)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-zinc-900">{fullName}</h1>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200">
                  {isTeacher ? 'Profesor' : 'Elev'}
                </span>
              </div>
              <p className="mt-0.5 text-sm text-zinc-500">{profile.email}</p>
              {profile.created_at && (
                <p className="mt-1 text-xs text-zinc-400">
                  Membru din {new Date(profile.created_at).toLocaleDateString('ro-RO')}
                </p>
              )}
            </div>
          </div>

          {!isEditing && (
            <button
              type="button"
              onClick={handleStartEdit}
              className="rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800"
            >
              Editează profilul
            </button>
          )}
        </div>

        {/* Statistici rapide */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-zinc-100 pt-5 sm:grid-cols-4">
          <div className="rounded-lg bg-zinc-50 p-3.5 text-xs">
            <p className="text-zinc-500">{isTeacher ? 'Clase create' : 'Clase înscrise'}</p>
            <p className="mt-1 text-lg font-bold text-zinc-900">{stats.classrooms_count}</p>
          </div>
          {isTeacher ? (
            <div className="rounded-lg bg-zinc-50 p-3.5 text-xs">
              <p className="text-zinc-500">Probleme create</p>
              <p className="mt-1 text-lg font-bold text-zinc-900">
                {stats.problems_created_count}
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-lg bg-zinc-50 p-3.5 text-xs">
                <p className="text-zinc-500">Probleme rezolvate</p>
                <p className="mt-1 text-lg font-bold text-emerald-700">
                  {stats.solved_problems_count}
                </p>
              </div>
              <div className="rounded-lg bg-zinc-50 p-3.5 text-xs">
                <p className="text-zinc-500">Experiență (XP)</p>
                <p className="mt-1 text-lg font-bold text-zinc-900">
                  {profile.xp_points ?? 0} XP
                </p>
              </div>
              <div className="rounded-lg bg-zinc-50 p-3.5 text-xs">
                <p className="text-zinc-500">Streak curent</p>
                <p className="mt-1 text-lg font-bold text-zinc-900">
                  {profile.current_streak ?? 0} zile
                </p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Vizualizare detalii sau Formular editare */}
      {isEditing ? (
        <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-zinc-900">Editează datele profilului</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Email-ul și rolul contului nu pot fi modificate direct din profil.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-700" htmlFor="first_name">
                  Prenume *
                </label>
                <input
                  id="first_name"
                  type="text"
                  required
                  maxLength={60}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700" htmlFor="last_name">
                  Nume *
                </label>
                <input
                  id="last_name"
                  type="text"
                  required
                  maxLength={60}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-700" htmlFor="school">
                  Instituție / Școală / Facultate
                </label>
                <input
                  id="school"
                  type="text"
                  maxLength={120}
                  placeholder="Ex: Colegiul Național ... / FMI UniBuc"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700" htmlFor="grade_level">
                  {isTeacher ? 'Nivel predat' : 'Clasă / An de studiu'}
                </label>
                <select
                  id="grade_level"
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                >
                  {GRADE_OPTIONS.map((opt) => (
                    <option key={opt || 'none'} value={opt}>
                      {opt || 'Nespecificat'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="preferred_language"
                >
                  Limbaj de programare preferat
                </label>
                <select
                  id="preferred_language"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as 'cpp' | 'python')}
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                >
                  <option value="cpp">C++ 17 (GCC 14)</option>
                  <option value="python">Python 3</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700" htmlFor="github_url">
                  Link GitHub / Portofoliu
                </label>
                <input
                  id="github_url"
                  type="url"
                  maxLength={200}
                  placeholder="https://github.com/username"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="bio">
                  Despre mine (Bio)
                </label>
                <span className="text-[11px] text-zinc-400">{bio.length}/300</span>
              </div>
              <textarea
                id="bio"
                rows={3}
                maxLength={300}
                placeholder="Scurtă descriere despre obiectivele tale în programare..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setIsEditing(false)
                  setError(null)
                  if (defaultEditing) {
                    router.replace('/dashboard/profile')
                  }
                }}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
              >
                Anulează
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-lg bg-black px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
              >
                {isSaving ? 'Se salvează...' : 'Salvează modificările'}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-zinc-900">Detalii profil</h2>

          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-zinc-100 bg-zinc-50/70 p-3.5">
              <dt className="text-xs font-medium text-zinc-500">Instituție / Școală</dt>
              <dd className="mt-1 font-medium text-zinc-900">
                {profile.school || <span className="text-zinc-400">Nespecificat</span>}
              </dd>
            </div>

            <div className="rounded-lg border border-zinc-100 bg-zinc-50/70 p-3.5">
              <dt className="text-xs font-medium text-zinc-500">
                {isTeacher ? 'Nivel predat' : 'Clasă / An de studiu'}
              </dt>
              <dd className="mt-1 font-medium text-zinc-900">
                {profile.grade_level || <span className="text-zinc-400">Nespecificat</span>}
              </dd>
            </div>

            <div className="rounded-lg border border-zinc-100 bg-zinc-50/70 p-3.5">
              <dt className="text-xs font-medium text-zinc-500">Limbaj preferat</dt>
              <dd className="mt-1 font-medium text-zinc-900">
                {LANGUAGE_LABELS[profile.preferred_language ?? 'cpp'] ?? 'C++ 17 (GCC 14)'}
              </dd>
            </div>

            <div className="rounded-lg border border-zinc-100 bg-zinc-50/70 p-3.5">
              <dt className="text-xs font-medium text-zinc-500">GitHub / Portofoliu</dt>
              <dd className="mt-1 truncate font-medium text-zinc-900">
                {profile.github_url ? (
                  <a
                    href={profile.github_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-zinc-900 underline hover:text-zinc-600"
                  >
                    {profile.github_url}
                  </a>
                ) : (
                  <span className="text-zinc-400">Nespecificat</span>
                )}
              </dd>
            </div>

            <div className="rounded-lg border border-zinc-100 bg-zinc-50/70 p-3.5 sm:col-span-2">
              <dt className="text-xs font-medium text-zinc-500">Despre mine (Bio)</dt>
              <dd className="mt-1 whitespace-pre-wrap text-zinc-800">
                {profile.bio || <span className="text-zinc-400">Nu ai adăugat încă o descriere.</span>}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  )
}
