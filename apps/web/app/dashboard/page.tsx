import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient, getAuthUser } from '../../utils/supabase/server'
import { fetchLaravelApi } from '../../utils/api/server'
import { createClassroom, joinClassroom } from './actions'

type ProfileSummary = {
    first_name: string | null
    last_name: string | null
    role: string | null
    xp_points: number | null
    current_streak: number | null
}

type Classroom = {
    id: string
    name: string
    invite_code: string
    students_count?: number
    problems_count?: number
    pending_assignments_count?: number
    teacher?: {
        first_name: string | null
        last_name: string | null
    }
}

export default async function DashboardPage(props: {
    searchParams: Promise<{ error?: string; success?: string }>
}) {
    const [searchParams, user] = await Promise.all([props.searchParams, getAuthUser()])

    if (!user) {
        redirect('/login')
    }

    let profile: ProfileSummary | null = null
    let classrooms: Classroom[] = []
    let apiError: string | null = null

    try {
        const data = await fetchLaravelApi<{
            profile?: ProfileSummary
            classrooms: Classroom[]
        }>('/api/classrooms')
        classrooms = data.classrooms
        profile = data.profile ?? null
    } catch (err: unknown) {
        apiError =
            err instanceof Error && err.message.startsWith('Laravel API error')
                ? err.message
                : 'Nu se poate comunica cu API-ul Laravel (verifică php artisan serve).'
    }

    if (!profile) {
        const supabase = await createClient()
        const { data } = await supabase
            .from('profiles')
            .select('first_name, last_name, role, xp_points, current_streak')
            .eq('id', user.id)
            .single()
        profile = data
    }

    const isTeacher = profile?.role === 'teacher'

    return (
        <div>
            <main className="mx-auto max-w-6xl px-6 py-10">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">
                            Salut, {profile?.first_name || 'utilizator'}!
                        </h1>
                        <p className="mt-1 text-sm text-zinc-500">
                            {isTeacher
                                ? 'Creează clase și distribuie codul de invitație elevilor.'
                                : 'Înscrie-te într-o clasă cu codul primit de la profesor.'}
                        </p>
                    </div>
                    {!isTeacher && (
                        <div className="flex gap-3">
                            <div className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm">
                                <span className="text-zinc-500">XP:</span>{' '}
                                <strong className="font-semibold">{profile?.xp_points ?? 0}</strong>
                            </div>
                            <div className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm">
                                <span className="text-zinc-500">Streak:</span>{' '}
                                <strong className="font-semibold">{profile?.current_streak ?? 0} zile</strong>
                            </div>
                        </div>
                    )}
                </div>
                {(searchParams.error || apiError) && (
                    <div className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
                        {searchParams.error || apiError}
                    </div>
                )}
                {searchParams.success && (
                    <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-700">
                        {searchParams.success}
                    </div>
                )}
                {/* Formular rapid: Creeaza clasa (Profesor) sau Intra cu cod (Elev) */}
                <section className="mt-8 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
                    {isTeacher ? (
                        <form action={createClassroom} className="flex flex-col gap-3 sm:flex-row">
                            <input
                                name="name"
                                type="text"
                                required
                                minLength={2}
                                placeholder="Ex: Algoritmică - Clasa a X-a A"
                                className="flex-1 rounded-lg border border-zinc-300 px-4 py-2.5 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                            />
                            <button
                                type="submit"
                                className="rounded-lg bg-black px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors"
                            >
                                + Creează clasă
                            </button>
                        </form>
                    ) : (
                        <form action={joinClassroom} className="flex flex-col gap-3 sm:flex-row">
                            <input
                                name="invite_code"
                                type="text"
                                required
                                placeholder="Introdu codul de invitație (ex: AB12CD)"
                                className="flex-1 rounded-lg border border-zinc-300 px-4 py-2.5 text-sm uppercase focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
                            />
                            <button
                                type="submit"
                                className="rounded-lg bg-black px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors"
                            >
                                Intră în clasă
                            </button>
                        </form>
                    )}
                </section>
                {/* Lista de clase */}
                <section className="mt-8">
                    <h2 className="text-lg font-semibold">
                        {isTeacher ? 'Clasele tale' : 'Clasele în care ești înscris'}
                    </h2>
                    {classrooms.length === 0 ? (
                        <div className="mt-4 rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center text-sm text-zinc-500">
                            {isTeacher
                                ? 'Nu ai creat nicio clasă încă. Folosește formularul de mai sus.'
                                : 'Nu ești înscris în nicio clasă încă. Cere codul de invitație de la profesor.'}
                        </div>
                    ) : (
                        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {classrooms.map((classroom) => {
                                const pendingCount = classroom.pending_assignments_count ?? 0
                                return (
                                    <div
                                        key={classroom.id}
                                        className={`flex h-[176px] flex-col justify-between rounded-xl border bg-white p-6 shadow-sm transition-colors hover:border-zinc-400 ${
                                            !isTeacher && pendingCount > 0
                                                ? 'border-amber-300/90'
                                                : 'border-zinc-200'
                                        }`}
                                    >
                                        <Link
                                            href={`/dashboard/classrooms/${classroom.id}`}
                                            className="flex flex-1 flex-col justify-between"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <h3 className="line-clamp-2 font-semibold leading-snug text-zinc-900">
                                                    {classroom.name}
                                                </h3>
                                                {isTeacher && (
                                                    <span className="shrink-0 rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                                                        {classroom.invite_code}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-zinc-500">
                                                <div className="flex items-center gap-3">
                                                    {isTeacher && (
                                                        <span>{classroom.students_count ?? 0} elevi</span>
                                                    )}
                                                    <span>{classroom.problems_count ?? 0} probleme</span>
                                                </div>

                                                {!isTeacher && pendingCount > 0 && (
                                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                                                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                                        {pendingCount}{' '}
                                                        {pendingCount === 1
                                                            ? 'temă netrimisă'
                                                            : 'teme netrimise'}
                                                    </span>
                                                )}
                                            </div>
                                        </Link>

                                        {isTeacher && (
                                            <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs">
                                                <Link
                                                    href={`/dashboard/classrooms/${classroom.id}`}
                                                    className="font-medium text-zinc-600 hover:text-black"
                                                >
                                                    Deschide clasa
                                                </Link>
                                                <Link
                                                    href={`/dashboard/classrooms/${classroom.id}/analytics`}
                                                    className="font-semibold text-zinc-900 hover:underline"
                                                >
                                                    Analiză AI →
                                                </Link>
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </section>
            </main>
        </div>
    )
}