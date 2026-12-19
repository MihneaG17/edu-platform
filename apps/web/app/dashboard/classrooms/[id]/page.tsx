import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getAuthUser } from '../../../../utils/supabase/server'
import { fetchLaravelApi } from '../../../../utils/api/server'
import ClassroomWorkspace, { type StudentSummary } from './ClassroomWorkspace'
import DeleteClassroomButton from './DeleteClassroomButton'
import type { EditableProblem } from './ProblemForm'
import type {
    AssignmentRecord,
    CatalogProblemOption,
    ClassroomMaterialRecord,
} from './actions'

type ClassroomDetail = {
    id: string
    name: string
    invite_code: string
    teacher?: {
        id: string
        first_name: string | null
        last_name: string | null
    } | null
    problems: EditableProblem[]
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

    const [classroomRes, assignmentsRes, materialsRes] = await Promise.all([
        fetchLaravelApi<{
            viewer_role?: string
            classroom: ClassroomDetail
        }>(`/api/classrooms/${id}`).catch(() => null),
        fetchLaravelApi<{ assignments: AssignmentRecord[] }>(
            `/api/classrooms/${id}/assignments`
        ).catch(() => ({ assignments: [] })),
        fetchLaravelApi<{ materials: ClassroomMaterialRecord[] }>(
            `/api/classrooms/${id}/materials`
        ).catch(() => ({ materials: [] })),
    ])

    if (!classroomRes) {
        redirect('/dashboard?error=' + encodeURIComponent('Nu ai acces la aceasta clasa'))
    }

    const isTeacher = classroomRes.viewer_role === 'teacher'
    const classroom = classroomRes.classroom
    const teacherName = [classroom.teacher?.first_name, classroom.teacher?.last_name]
        .filter(Boolean)
        .join(' ')
        .trim()

    let catalogProblems: CatalogProblemOption[] = []
    if (isTeacher) {
        const catRes = await fetchLaravelApi<{ problems: CatalogProblemOption[] }>(
            '/api/catalog/problems'
        ).catch(() => ({ problems: [] }))
        catalogProblems = catRes.problems
    }

    return (
        <div>
            <div className="border-b border-zinc-200 bg-white">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
                    <div className="flex items-center gap-4">
                        <Link href="/dashboard" className="text-sm font-medium text-zinc-500 hover:text-black">
                            ← Înapoi la Dashboard
                        </Link>
                        <div>
                            <h1 className="text-lg font-bold leading-tight">{classroom.name}</h1>
                            {teacherName && (
                                <p className="text-xs text-zinc-500">
                                    Profesor: <span className="font-medium text-zinc-700">{teacherName}</span>
                                </p>
                            )}
                        </div>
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
                            <DeleteClassroomButton
                                classroomId={classroom.id}
                                classroomName={classroom.name}
                            />
                        </div>
                    )}
                </div>
            </div>

            <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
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

                <ClassroomWorkspace
                    classroomId={classroom.id}
                    isTeacher={isTeacher}
                    problems={classroom.problems}
                    students={classroom.students ?? []}
                    assignments={assignmentsRes.assignments}
                    materials={materialsRes.materials}
                    catalogProblems={catalogProblems}
                />
            </main>
        </div>
    )
}
