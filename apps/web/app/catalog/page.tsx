import Link from 'next/link'
import { fetchLaravelApi } from '../../utils/api/server'

type CatalogLessonSummary = {
  id: string
  slug: string
  title: string
  concept_tags: string[]
  problems_count: number
  solved_count: number
}

type CatalogChapter = {
  id: string
  slug: string
  title: string
  description: string | null
  problems_count: number
  solved_count: number
  lessons: CatalogLessonSummary[]
}

type CatalogGrade = {
  id: string
  slug: string
  title: string
  problems_count: number
  solved_count: number
  chapters: CatalogChapter[]
}

export default async function CatalogPage() {
  let grades: CatalogGrade[] = []
  let apiError: string | null = null

  try {
    const data = await fetchLaravelApi<{ grades: CatalogGrade[] }>('/api/catalog')
    grades = data.grades
  } catch {
    apiError = 'Nu s-a putut încărca catalogul public. Verifică API-ul Laravel.'
  }

  return (
    <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900">
            Catalog Public de Lecții &amp; Probleme
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Parcurge lecțiile teoretice pe clase și capitole și rezolvă problemele aferente cu
            evaluatorul automat (C++ &amp; Python) și Tutorul AI Socratic.
          </p>
        </div>
      </div>

      {apiError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          {apiError}
        </div>
      )}

      {grades.length === 0 && !apiError ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center text-sm text-zinc-500">
          Catalogul nu are lecții încă. Rulează `php artisan db:seed --class=CurriculumSeeder`.
        </div>
      ) : (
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
                                  className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${lesson.problems_count > 0 &&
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
      )}
    </main>
  )
}
