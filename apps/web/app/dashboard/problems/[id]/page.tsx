import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '../../../../utils/supabase/server'
import { fetchLaravelApi } from '../../../../utils/api/server'
import CodeWorkspace from './CodeWorkspace'
import type { SubmissionRecord } from './actions'

type TestCase = {
    id: string
    input_data: string
    expected_output: string
    is_hidden: boolean
    points_weight: number
}

type ProblemDetail = {
    id: string
    classroom_id: string
    name: string
    description: string
    difficulty: 'easy' | 'medium' | 'hard'
    time_limit_ms: number
    memory_limit_mb: number
    concept_tags: string[]
    classroom?: {
        id: string
        name: string
    }
    test_cases: TestCase[]
}

export default async function ProblemDetailPage(props: {
    params: Promise<{ id: string }>
}) {
    const { id } = await props.params
    const supabase = await createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    const isTeacher = profile?.role === 'teacher'

    let problem: ProblemDetail | null = null
    try {
        const data = await fetchLaravelApi<{ problem: ProblemDetail }>(`/api/problems/${id}`)
        problem = data.problem
    } catch {
        redirect('/dashboard?error=' + encodeURIComponent('Nu ai acces la această problemă.'))
    }

    let initialSubmissions: SubmissionRecord[] = []
    try {
        const subData = await fetchLaravelApi<{ submissions: SubmissionRecord[] }>(
            `/api/problems/${id}/submissions`
        )
        initialSubmissions = subData.submissions
    } catch {
        initialSubmissions = []
    }

    return (
        <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900">
            <header className="border-b border-zinc-200 bg-white">
                <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-4">
                        <Link
                            href={`/dashboard/classrooms/${problem.classroom_id}`}
                            className="text-sm font-medium text-zinc-500 hover:text-black"
                        >
                            ← {problem.classroom?.name || 'Înapoi la clasă'}
                        </Link>
                        <h1 className="text-lg font-bold">{problem.name}</h1>
                        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-zinc-700">
                            {problem.difficulty}
                        </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-zinc-500">
                        <span>Timp: {problem.time_limit_ms} ms</span>
                        <span>Memorie: {problem.memory_limit_mb} MB</span>
                    </div>
                </div>
            </header>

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

                <section className="grid items-start gap-6 lg:grid-cols-3">
                    <div className="lg:col-span-2">
                        <CodeWorkspace
                            problemId={problem.id}
                            initialSubmissions={initialSubmissions}
                            isTeacher={isTeacher}
                        />
                    </div>

                    <div className="flex min-h-[472px] flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center">
                        <h2 className="text-base font-semibold text-zinc-800">Tutor AI</h2>
                        <p className="mt-2 text-sm text-zinc-500">
                            TBD: integrez aici chat-ul cu Tutorul AI care oferă indicii
                            logice în timp real.
                        </p>
                    </div>
                </section>
            </main>
        </div>
    )
}