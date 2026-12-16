import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { fetchLaravelApi } from '../../../../utils/api/server'

type LessonDetailResponse = {
  lesson: {
    id: string
    slug: string
    title: string
    content_markdown: string
    concept_tags: string[]
    chapter: {
      id: string
      slug: string
      title: string
      grade: {
        id: string
        slug: string
        title: string
      } | null
    } | null
  }
  problems: Array<{
    id: string
    name: string
    difficulty: 'easy' | 'medium' | 'hard'
    concept_tags: string[]
    time_limit_ms: number
    memory_limit_mb: number
    solved: boolean
  }>
}

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-900 ring-1 ring-zinc-200"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950">
          {part.slice(2, -2)}
        </strong>
      )
    }
    return part
  })
}

function LessonMarkdown({ content }: { content: string }) {
  const blocks = content.split(/(```[\s\S]*?```)/g)

  return (
    <div className="space-y-4 text-sm leading-relaxed text-zinc-700">
      {blocks.map((block, bIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const code = block.slice(3, -3).replace(/^[a-zA-Z0-9_+-]*\n/, '')
          return (
            <pre
              key={bIdx}
              className="overflow-x-auto rounded-xl bg-zinc-950 p-4 font-mono text-xs text-zinc-100"
            >
              {code.trim()}
            </pre>
          )
        }

        const lines = block
          .split('\n')
          .map((l) => l.trimEnd())
          .filter((l) => l.trim() !== '')

        const elements: ReactNode[] = []
        let bullets: string[] = []

        const flushBullets = (key: string) => {
          if (bullets.length === 0) return
          elements.push(
            <ul key={key} className="list-disc space-y-1.5 pl-5">
              {bullets.map((item, i) => (
                <li key={i}>{renderInline(item)}</li>
              ))}
            </ul>
          )
          bullets = []
        }

        lines.forEach((line, lIdx) => {
          if (line.startsWith('# ')) {
            flushBullets(`${bIdx}-${lIdx}-b`)
            elements.push(
              <h1 key={`${bIdx}-${lIdx}`} className="text-2xl font-bold text-zinc-950">
                {line.slice(2)}
              </h1>
            )
          } else if (line.startsWith('## ')) {
            flushBullets(`${bIdx}-${lIdx}-b`)
            elements.push(
              <h2 key={`${bIdx}-${lIdx}`} className="pt-2 text-lg font-bold text-zinc-900">
                {line.slice(3)}
              </h2>
            )
          } else if (/^(?:[-*]|\d+\.)\s+/.test(line)) {
            bullets.push(line.replace(/^(?:[-*]|\d+\.)\s+/, ''))
          } else {
            flushBullets(`${bIdx}-${lIdx}-b`)
            elements.push(<p key={`${bIdx}-${lIdx}`}>{renderInline(line)}</p>)
          }
        })

        flushBullets(`${bIdx}-end`)
        return (
          <div key={bIdx} className="space-y-3">
            {elements}
          </div>
        )
      })}
    </div>
  )
}

export default async function CatalogLessonPage(props: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await props.params

  let data: LessonDetailResponse | null = null
  try {
    data = await fetchLaravelApi<LessonDetailResponse>(`/api/catalog/lessons/${slug}`)
  } catch {
    redirect('/catalog')
  }

  if (!data) {
    redirect('/catalog')
  }

  const { lesson, problems } = data

  return (
    <div>
      <div className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-6 py-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-zinc-500">
            <Link href="/catalog" className="font-medium hover:text-black">
              ← Catalog
            </Link>
            {lesson.chapter?.grade && (
              <>
                <span>/</span>
                <span>{lesson.chapter.grade.title}</span>
              </>
            )}
            {lesson.chapter && (
              <>
                <span>/</span>
                <span className="font-medium text-zinc-800">{lesson.chapter.title}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-8">
        <article className="rounded-xl border border-zinc-200 bg-white p-8 shadow-sm">
          <LessonMarkdown content={lesson.content_markdown} />

          {lesson.concept_tags.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
              {lesson.concept_tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </article>

        <section className="space-y-4">
          <h2 className="text-lg font-bold text-zinc-900">
            Probleme aferente lecției ({problems.length})
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            {problems.map((p) => (
              <Link
                key={p.id}
                href={`/dashboard/problems/${p.id}`}
                className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm transition-colors hover:border-zinc-400"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-zinc-900">{p.name}</h3>
                    <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-zinc-700">
                      {p.difficulty}
                    </span>
                  </div>
                  {p.concept_tags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {p.concept_tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs">
                  <span className="text-zinc-500">
                    {p.time_limit_ms} ms • {p.memory_limit_mb} MB
                  </span>
                  {p.solved ? (
                    <span className="font-semibold text-emerald-700">Rezolvată ✓</span>
                  ) : (
                    <span className="font-semibold text-zinc-900">Rezolvă →</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
