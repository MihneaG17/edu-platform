'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'

export type CatalogLessonSummary = {
  id: string
  slug: string
  title: string
  concept_tags: string[]
  problems_count: number
  solved_count: number
}

export type CatalogChapter = {
  id: string
  slug: string
  title: string
  description: string | null
  problems_count: number
  solved_count: number
  lessons: CatalogLessonSummary[]
}

export type CatalogGrade = {
  id: string
  slug: string
  title: string
  problems_count: number
  solved_count: number
  chapters: CatalogChapter[]
}

export type CatalogProblemItem = {
  id: string
  name: string
  difficulty: 'easy' | 'medium' | 'hard'
  concept_tags: string[]
  solved: boolean
  lesson: {
    slug: string
    title: string
    chapter?: string | null
    chapter_slug?: string | null
    grade?: string | null
    grade_slug?: string | null
  } | null
}

const DIFFICULTY_STYLES: Record<CatalogProblemItem['difficulty'], { label: string; className: string }> = {
  easy: {
    label: 'Ușor',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  },
  medium: {
    label: 'Mediu',
    className: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  },
  hard: {
    label: 'Dificil',
    className: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  },
}

export default function CatalogExplorer({
  grades,
  problems,
}: {
  grades: CatalogGrade[]
  problems: CatalogProblemItem[]
}) {
  const [viewMode, setViewMode] = useState<'lessons' | 'problems'>('lessons')
  const [search, setSearch] = useState('')
  const [gradeSlug, setGradeSlug] = useState('')
  const [chapterSlug, setChapterSlug] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'solved' | 'unsolved'>('all')

  const availableChapters = useMemo(() => {
    const sourceGrades = gradeSlug ? grades.filter((g) => g.slug === gradeSlug) : grades
    return sourceGrades.flatMap((g) =>
      g.chapters.map((ch) => ({
        slug: ch.slug,
        title: ch.title,
        gradeTitle: g.title,
      }))
    )
  }, [grades, gradeSlug])

  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const p of problems) {
      for (const tag of p.concept_tags ?? []) {
        if (tag.trim() !== '') {
          set.add(tag)
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [problems])

  const hasActiveFilters = Boolean(
    search.trim() || gradeSlug || chapterSlug || difficulty || tagFilter || statusFilter !== 'all'
  )

  const filteredProblems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return problems.filter((p) => {
      if (query) {
        const matchesName = p.name.toLowerCase().includes(query)
        const matchesLesson = (p.lesson?.title ?? '').toLowerCase().includes(query)
        const matchesTag = (p.concept_tags ?? []).some((t) => t.toLowerCase().includes(query))
        if (!matchesName && !matchesLesson && !matchesTag) {
          return false
        }
      }

      if (gradeSlug && p.lesson?.grade_slug !== gradeSlug) {
        return false
      }

      if (chapterSlug && p.lesson?.chapter_slug !== chapterSlug) {
        return false
      }

      if (difficulty && p.difficulty !== difficulty) {
        return false
      }

      if (tagFilter && !(p.concept_tags ?? []).includes(tagFilter)) {
        return false
      }

      if (statusFilter === 'solved' && !p.solved) {
        return false
      }
      if (statusFilter === 'unsolved' && p.solved) {
        return false
      }

      return true
    })
  }, [problems, search, gradeSlug, chapterSlug, difficulty, tagFilter, statusFilter])

  const totalSolved = useMemo(() => problems.filter((p) => p.solved).length, [problems])

  function handleResetFilters() {
    setSearch('')
    setGradeSlug('')
    setChapterSlug('')
    setDifficulty('')
    setTagFilter('')
    setStatusFilter('all')
  }

  function handleGradeChange(nextGradeSlug: string) {
    setGradeSlug(nextGradeSlug)
    if (nextGradeSlug && chapterSlug) {
      const stillValid = grades
        .find((g) => g.slug === nextGradeSlug)
        ?.chapters.some((ch) => ch.slug === chapterSlug)
      if (!stillValid) {
        setChapterSlug('')
      }
    }
  }

  const effectiveView = hasActiveFilters ? 'problems' : viewMode

  return (
    <div className="space-y-8">
      {/* Toolbar: Tabs + Search & Filters */}
      <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-1">
            <button
              type="button"
              onClick={() => {
                handleResetFilters()
                setViewMode('lessons')
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                effectiveView === 'lessons'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Lecții pe clase
            </button>
            <button
              type="button"
              onClick={() => setViewMode('problems')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                effectiveView === 'problems'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Toate problemele ({problems.length})
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span>
              Progres general:{' '}
              <strong className="text-zinc-900">
                {totalSolved}/{problems.length}
              </strong>{' '}
              rezolvate
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
              >
                Resetează filtrele
              </button>
            )}
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="space-y-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              if (e.target.value.trim()) setViewMode('problems')
            }}
            placeholder="Caută problemă, lecție sau concept (ex: palindrom, Euclid)..."
            aria-label="Caută probleme în catalog"
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
          />

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              value={gradeSlug}
              onChange={(e) => {
                handleGradeChange(e.target.value)
                if (e.target.value) setViewMode('problems')
              }}
              aria-label="Filtrează după clasă"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="">Toate clasele</option>
              {grades.map((g) => (
                <option key={g.id} value={g.slug}>
                  {g.title}
                </option>
              ))}
            </select>

            <select
              value={chapterSlug}
              onChange={(e) => {
                setChapterSlug(e.target.value)
                if (e.target.value) setViewMode('problems')
              }}
              aria-label="Filtrează după capitol"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="">Toate capitolele</option>
              {availableChapters.map((ch) => (
                <option key={ch.slug} value={ch.slug}>
                  {gradeSlug ? ch.title : `${ch.gradeTitle} — ${ch.title}`}
                </option>
              ))}
            </select>

            <select
              value={difficulty}
              onChange={(e) => {
                setDifficulty(e.target.value)
                if (e.target.value) setViewMode('problems')
              }}
              aria-label="Filtrează după dificultate"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="">Orice dificultate</option>
              <option value="easy">Ușor (Easy)</option>
              <option value="medium">Mediu (Medium)</option>
              <option value="hard">Dificil (Hard)</option>
            </select>

            <select
              value={tagFilter}
              onChange={(e) => {
                setTagFilter(e.target.value)
                if (e.target.value) setViewMode('problems')
              }}
              aria-label="Filtrează după concept"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="">Toate conceptele</option>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                const next = e.target.value as 'all' | 'solved' | 'unsolved'
                setStatusFilter(next)
                if (next !== 'all') setViewMode('problems')
              }}
              aria-label="Filtrează după status"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="all">Orice status</option>
              <option value="unsolved">Nerezolvate</option>
              <option value="solved">Rezolvate</option>
            </select>
          </div>
        </div>
      </div>

      {/* VIEW 1: Curriculum Tree (Grades -> Chapters -> Lessons) */}
      {effectiveView === 'lessons' ? (
        <div className="space-y-10">
          {grades.map((grade) => {
            const gradePct =
              grade.problems_count > 0
                ? Math.round((grade.solved_count / grade.problems_count) * 100)
                : 0

            return (
              <section key={grade.id} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3">
                  <h2 className="text-xl font-bold text-zinc-900">{grade.title}</h2>
                  <div className="flex items-center gap-3 text-xs text-zinc-600">
                    <span className="font-semibold">
                      {grade.solved_count}/{grade.problems_count} probleme rezolvate ({gradePct}%)
                    </span>
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${gradePct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {grade.chapters.map((chapter) => {
                    const chPct =
                      chapter.problems_count > 0
                        ? Math.round((chapter.solved_count / chapter.problems_count) * 100)
                        : 0

                    return (
                      <div
                        key={chapter.id}
                        className="flex h-[220px] flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm"
                      >
                        <div className="min-h-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="line-clamp-2 text-base font-bold leading-snug text-zinc-900">
                              {chapter.title}
                            </h3>
                            <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700">
                              {chapter.solved_count}/{chapter.problems_count}
                            </span>
                          </div>
                          {chapter.description && (
                            <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-zinc-500">
                              {chapter.description}
                            </p>
                          )}
                        </div>

                        <div className="mt-auto pt-3">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${chPct}%` }}
                            />
                          </div>

                          <div className="mt-3 max-h-[92px] space-y-2 overflow-y-auto">
                            {chapter.lessons.map((lesson) => (
                              <Link
                                key={lesson.id}
                                href={`/catalog/lessons/${lesson.slug}`}
                                className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs transition-colors hover:border-zinc-400 hover:bg-white"
                              >
                                <span className="truncate font-semibold text-zinc-900">
                                  {lesson.title}
                                </span>
                                <span
                                  className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${
                                    lesson.problems_count > 0 &&
                                    lesson.solved_count === lesson.problems_count
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-white text-zinc-600 ring-1 ring-zinc-200'
                                  }`}
                                >
                                  {lesson.solved_count}/{lesson.problems_count} →
                                </span>
                              </Link>
                            ))}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        /* VIEW 2: Searchable & Filterable Public Problems List */
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-900">
              {filteredProblems.length}{' '}
              {filteredProblems.length === 1 ? 'problemă găsită' : 'probleme găsite'}
            </h2>
          </div>

          {filteredProblems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center text-sm text-zinc-500">
              Nicio problemă nu corespunde filtrelor selectate.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProblems.map((problem) => {
                const diffMeta = DIFFICULTY_STYLES[problem.difficulty]
                return (
                  <div
                    key={problem.id}
                    className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm transition-colors hover:border-zinc-400"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/dashboard/problems/${problem.id}`}
                          className="text-sm font-bold text-zinc-900 hover:underline"
                        >
                          {problem.name}
                        </Link>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${diffMeta.className}`}
                        >
                          {diffMeta.label}
                        </span>
                      </div>

                      {problem.lesson && (
                        <p className="mt-1.5 text-xs text-zinc-500">
                          {problem.lesson.grade ? `${problem.lesson.grade} • ` : ''}
                          <Link
                            href={`/catalog/lessons/${problem.lesson.slug}`}
                            className="font-medium text-zinc-700 hover:underline"
                          >
                            {problem.lesson.title}
                          </Link>
                        </p>
                      )}

                      {problem.concept_tags?.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {problem.concept_tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                setTagFilter(tag)
                                setViewMode('problems')
                              }}
                              className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                                tagFilter === tag
                                  ? 'bg-zinc-900 text-white'
                                  : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                              }`}
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3">
                      {problem.solved ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                          ✓ Rezolvată
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-zinc-400">Nerezolvată</span>
                      )}

                      <Link
                        href={`/dashboard/problems/${problem.id}`}
                        className="text-xs font-semibold text-zinc-900 hover:underline"
                      >
                        Rezolvă →
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
