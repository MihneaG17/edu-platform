import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getAuthUser } from '../../../../utils/supabase/server'
import { fetchLaravelApi } from '../../../../utils/api/server'
import ProblemWorkspace from './ProblemWorkspace'
import type {
    SubmissionRecord,
    TutorMessageRecord,
    TutorSessionRecord,
} from './actions'

type TestCase = {
    id: string
    input_data: string
    expected_output: string
    is_hidden: boolean
    points_weight: number
}

type ProblemDetail = {
    id: string
    classroom_id: string | null
    is_public?: boolean
    name: string
    description: string
    difficulty: 'easy' | 'medium' | 'hard'
    time_limit_ms: number
    memory_limit_mb: number
    concept_tags: string[]
    classroom?: {
        id: string
        name: string
    } | null
    lesson?: {
        id: string
        slug: string
        title: string
    } | null
    test_cases: TestCase[]
}

export default async function ProblemDetailPage(props: {
    params: Promise<{ id: string }>
}) {
    const [{ id }, user] = await Promise.all([props.params, getAuthUser()])

    if (!user) {
        redirect('/login')
    }

    const problemData = await fetchLaravelApi<{
        viewer_role?: string
        viewer_preferred_language?: 'cpp' | 'python'
        problem: ProblemDetail
        submissions?: SubmissionRecord[]
        tutor_session?: TutorSessionRecord | null
        tutor_messages?: TutorMessageRecord[]
    }>(`/api/problems/${id}?include_submissions=1&include_tutor_session=1`).catch(() => null)

    if (!problemData) {
        redirect('/dashboard?error=' + encodeURIComponent('Nu ai acces la această problemă.'))
    }

    const isTeacher = problemData.viewer_role === 'teacher'
    const defaultLanguage = problemData.viewer_preferred_language === 'python' ? 'python' : 'cpp'
    const problem = problemData.problem
    const initialSubmissions: SubmissionRecord[] = problemData.submissions ?? []
    const initialTutorSession: TutorSessionRecord | null = problemData.tutor_session ?? null
    const initialTutorMessages: TutorMessageRecord[] = problemData.tutor_messages ?? []

    const backHref = problem.classroom_id
        ? `/dashboard/classrooms/${problem.classroom_id}`
        : problem.lesson?.slug
            ? `/catalog/lessons/${problem.lesson.slug}`
            : '/catalog'
    const backLabel = problem.classroom_id
        ? problem.classroom?.name || 'Înapoi la clasă'
        : problem.lesson?.title || 'Înapoi la Catalog'

    return (
        <div>
            <div className="border-b border-zinc-200 bg-white">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
                    <div className="flex flex-wrap items-center gap-3">
                        <Link
                            href={backHref}
                            className="text-sm font-medium text-zinc-500 hover:text-black"
                        >
                            ← {backLabel}
                        </Link>
                        <h1 className="text-lg font-bold">{problem.name}</h1>
                        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-zinc-700">
                            {problem.difficulty}
                        </span>
                        {problem.is_public && (
                            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200">
                                Catalog Public
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-3 text-xs text-zinc-500">
                        <span>Timp: {problem.time_limit_ms} ms</span>
                        <span>Memorie: {problem.memory_limit_mb} MB</span>
                    </div>
                </div>
            </div>

            <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
                <section className="space-y-6 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
                    <div>
                        <h2 className="text-base font-semibold">Enunț</h2>
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700">
                            {problem.description}
                        </p>
                    </div>

                    {problem.concept_tags?.length > 0 && (
                        <div className="flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
                            {problem.concept_tags.map((tag) => (
                                <span
                                    key={tag}
                                    className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700"
                                >
                                    #{tag}
                                </span>
                            ))}
                        </div>
                    )}

                    <div className="border-t border-zinc-100 pt-4">
                        <h3 className="text-sm font-semibold">
                            {isTeacher ? 'Toate cazurile de test' : 'Exemple publice'} (
                            {problem.test_cases.length})
                        </h3>

                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {problem.test_cases.map((tc, index) => (
                                <div
                                    key={tc.id}
                                    className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs"
                                >
                                    <div className="mb-2 flex items-center justify-between">
                                        <span className="font-semibold text-zinc-700">Test #{index + 1}</span>
                                        {isTeacher && (
                                            <span
                                                className={`rounded px-2 py-0.5 font-medium ${tc.is_hidden
                                                    ? 'bg-amber-100 text-amber-800'
                                                    : 'bg-emerald-100 text-emerald-800'
                                                    }`}
                                            >
                                                {tc.is_hidden ? 'Ascuns' : 'Public'} • {tc.points_weight}p
                                            </span>
                                        )}
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div>
                                            <p className="font-medium text-zinc-500">Input</p>
                                            <pre className="mt-1 overflow-x-auto rounded bg-white p-2 font-mono text-zinc-900 ring-1 ring-zinc-200">
                                                {tc.input_data}
                                            </pre>
                                        </div>
                                        <div>
                                            <p className="font-medium text-zinc-500">Output așteptat</p>
                                            <pre className="mt-1 overflow-x-auto rounded bg-white p-2 font-mono text-zinc-900 ring-1 ring-zinc-200">
                                                {tc.expected_output}
                                            </pre>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                <ProblemWorkspace
                    problemId={problem.id}
                    initialSubmissions={initialSubmissions}
                    initialTutorSession={initialTutorSession}
                    initialTutorMessages={initialTutorMessages}
                    isTeacher={isTeacher}
                    defaultLanguage={defaultLanguage}
                />
            </main>
        </div>
    )
}