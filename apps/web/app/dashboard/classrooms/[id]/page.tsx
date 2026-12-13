import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getAuthUser } from '../../../../utils/supabase/server'
import { fetchLaravelApi } from '../../../../utils/api/server'
import { createProblem } from './actions'

type ProblemSummary = {
    id: string,
    name: string,
    difficulty: 'easy' | 'medium' | 'hard'
    concept_tags: string[]
}

type StudentSummary = {
    id: string
    first_name: string | null
    last_name: string | null
    email: string | null
}

type ClassroomDetail = {
    id: string
    name: string
    invite_code: string
    problems: ProblemSummary[]
    students?: StudentSummary[]
}

export default async function ClassroomDetailPage(props: {
    params: Promise<{ id: string }>
    searchParams: Promise<{ error?: string; success?: string }>
}) {
    const [{ id }, searchParams, user] = await Promise.all([
        props.params,
        props.searchParams,
        getAuthUser(),
    ])

    if (!user) {
        redirect('/login')
    }

    const classroomRes = await fetchLaravelApi<{
        viewer_role?: string
        classroom: ClassroomDetail
    }>(`/api/classrooms/${id}`).catch(() => null)

    if (!classroomRes) {
        redirect('/dashboard?error=' + encodeURIComponent('Nu ai acces la aceasta clasa'))
    }

    const isTeacher = classroomRes.viewer_role === 'teacher'
    const classroom = classroomRes.classroom

    const createProblemForClassroom = createProblem.bind(null, classroom.id)

    return (
        <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900">
            <header className="border-b border-zinc-200 bg-white">
                <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-4">
                        <Link href="/dashboard" className="text-sm font-medium text-zinc-500 hover:text-black">
                            ← Înapoi la Dashboard
                        </Link>
                        <h1 className="text-lg font-bold">{classroom.name}</h1>
                    </div>

                    {isTeacher && (
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-700">
                                Cod invitație: <span className="font-mono font-bold">{classroom.invite_code}</span>
                            </div>
                            <Link
                                href={`/dashboard/classrooms/${classroom.id}/analytics`}
                                className="rounded-lg bg-black px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800"
                            >
                                Analiză &amp; Rapoarte AI →
                            </Link>
                        </div>
                    )}
                </div>
            </header>

            <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
                {searchParams.error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
                        {searchParams.error}
                    </div>
                )}
                {searchParams.success && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-700">
                        {searchParams.success}
                    </div>
                )}

                {/* Lista de probleme */}
                <section>
                    <h2 className="text-lg font-semibold">Probleme asignate ({classroom.problems.length})</h2>

                    {classroom.problems.length === 0 ? (
                        <div className="mt-4 rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
                            Nu există probleme adăugate încă în această clasă.
                        </div>
                    ) : (
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                            {classroom.problems.map((problem) => (
                                <Link
                                    key={problem.id}
                                    href={`/dashboard/problems/${problem.id}`}
                                    className="block rounded-xl border border-zinc-200 bg-white p-5 shadow-sm hover:border-zinc-400 transition-colors"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="font-semibold text-zinc-900">{problem.name}</h3>
                                        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-zinc-700">
                                            {problem.difficulty}
                                        </span>
                                    </div>
                                    {problem.concept_tags?.length > 0 && (
                                        <div className="mt-3 flex flex-wrap gap-1.5">
                                            {problem.concept_tags.map((tag) => (
                                                <span
                                                    key={tag}
                                                    className="rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600"
                                                >
                                                    #{tag}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </Link>
                            ))}
                        </div>
                    )}
                </section>

                {/* Formular adaugare problema + lista elevi (doar pentru Profesor) */}
                {isTeacher && (
                    <div className="grid gap-8 lg:grid-cols-3">
                        <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm lg:col-span-2">
                            <h2 className="text-lg font-semibold">Adaugă o problemă nouă</h2>
                            <form action={createProblemForClassroom} className="mt-4 space-y-4">
                                <div className="grid gap-4 sm:grid-cols-3">
                                    <div className="sm:col-span-2">
                                        <label className="block text-sm font-medium text-zinc-700">Titlu problemă</label>
                                        <input
                                            name="name"
                                            required
                                            placeholder="Ex: Suma a două numere"
                                            className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-zinc-700">Dificultate</label>
                                        <select
                                            name="difficulty"
                                            defaultValue="easy"
                                            className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                                        >
                                            <option value="easy">Easy</option>
                                            <option value="medium">Medium</option>
                                            <option value="hard">Hard</option>
                                        </select>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-zinc-700">Enunț</label>
                                    <textarea
                                        name="description"
                                        required
                                        rows={4}
                                        placeholder="Descrie cerința, datele de intrare și datele de ieșire..."
                                        className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-zinc-700">
                                        Concepte / Tag-uri (separate prin virgulă)
                                    </label>
                                    <input
                                        name="concept_tags"
                                        placeholder="Ex: variabile, citire-afisare, bucle"
                                        className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                                    />
                                </div>

                                <div className="grid gap-4 border-t border-zinc-100 pt-4 sm:grid-cols-2">
                                    <div>
                                        <label className="block text-xs font-semibold uppercase text-zinc-600">
                                            Test Public (Exemplu) — Input
                                        </label>
                                        <textarea
                                            name="public_input"
                                            required
                                            rows={2}
                                            placeholder="2 3"
                                            className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold uppercase text-zinc-600">
                                            Test Public (Exemplu) — Expected Output
                                        </label>
                                        <textarea
                                            name="public_output"
                                            required
                                            rows={2}
                                            placeholder="5"
                                            className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <label className="block text-xs font-semibold uppercase text-zinc-600">
                                            Test Ascuns (Evaluare) — Input
                                        </label>
                                        <textarea
                                            name="hidden_input"
                                            rows={2}
                                            placeholder="100 250"
                                            className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold uppercase text-zinc-600">
                                            Test Ascuns (Evaluare) — Expected Output
                                        </label>
                                        <textarea
                                            name="hidden_output"
                                            rows={2}
                                            placeholder="350"
                                            className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    className="rounded-lg bg-black px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors"
                                >
                                    + Salvează problema
                                </button>
                            </form>
                        </section>

                        <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
                            <h2 className="text-lg font-semibold">
                                Elevi înscriși ({classroom.students?.length ?? 0})
                            </h2>
                            {!classroom.students?.length ? (
                                <p className="mt-3 text-sm text-zinc-500">Niciun elev înscris încă.</p>
                            ) : (
                                <ul className="mt-4 divide-y divide-zinc-100 text-sm">
                                    {classroom.students.map((student) => (
                                        <li key={student.id} className="py-2.5">
                                            <p className="font-medium text-zinc-900">
                                                {[student.first_name, student.last_name].filter(Boolean).join(' ') ||
                                                    'Elev'}
                                            </p>
                                            <p className="text-xs text-zinc-500">{student.email}</p>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </div>
                )}
            </main>
        </div>
    )
}