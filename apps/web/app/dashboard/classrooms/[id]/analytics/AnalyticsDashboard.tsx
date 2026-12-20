'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  getClassroomAnalytics,
  getStudentReport,
  getSubmissionAnalysis,
  type ClassroomAnalyticsPayload,
  type StudentReportPayload,
  type SubmissionAnalysisPayload,
} from './actions'

const WEAKNESS_LABELS: Record<string, string> = {
  sintaxa_cpp: 'Sintaxă C++',
  conditii_limita: 'Condiții limită',
  bucle_infinite: 'Bucle infinite',
  gestionare_memorie: 'Gestionare memorie',
  citire_afisare: 'Citire / Afișare I/O',
  logica_algoritmica: 'Logică algoritmică',
  complexitate_timp: 'Complexitate timp',
  structuri_date: 'Structuri de date',
  tipuri_date_overflow: 'Tipuri de date / Overflow',
  recursivitate: 'Recursivitate',
  initializare_variabile: 'Inițializare variabile',
  cazuri_particulare: 'Cazuri particulare',
}

const ERROR_COLORS: Record<string, string> = {
  accepted: '#10b981',
  wrong_answer: '#ef4444',
  compilation_error: '#f59e0b',
  time_limit_exceeded: '#f97316',
  runtime_error: '#e11d48',
}

const INDEPENDENCE_META: Record<string, { label: string; className: string }> = {
  high: {
    label: 'Independență ridicată',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  medium: {
    label: 'Independență medie',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  low: {
    label: 'Independență scăzută',
    className: 'bg-rose-100 text-rose-800 border-rose-200',
  },
}

const ERROR_PATTERN_LABELS: Record<string, string> = {
  syntax: 'Erori de sintaxă',
  logic_edge_cases: 'Logică & cazuri limită',
  complexity: 'Complexitate / TLE',
  io_format: 'Format I/O',
  runtime_memory: 'Runtime / Memorie',
  none: 'Fără tipar critic',
}

function formatWeakness(tag: string): string {
  if (WEAKNESS_LABELS[tag]) {
    return WEAKNESS_LABELS[tag]
  }
  const spaced = tag.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) {
    return '—'
  }
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  if (mins === 0) {
    return `${secs}s`
  }
  return `${mins}m ${secs.toString().padStart(2, '0')}s`
}

function formatStudentName(student: {
  first_name: string | null
  last_name: string | null
  email: string | null
}): string {
  const full = [student.first_name, student.last_name].filter(Boolean).join(' ').trim()
  return full || student.email || 'Elev'
}

function getWeaknessBarColor(percentage: number): string {
  if (percentage >= 40) return '#ef4444'
  if (percentage >= 20) return '#f59e0b'
  return '#3b82f6'
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '')
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export default function AnalyticsDashboard({
  data: initialData,
}: {
  data: ClassroomAnalyticsPayload
}) {
  const [data, setData] = useState<ClassroomAnalyticsPayload>(initialData)
  const [isLoadingScope, setIsLoadingScope] = useState(false)
  const [scopeError, setScopeError] = useState<string | null>(null)
  const [drawerMode, setDrawerMode] = useState<'none' | 'submission' | 'student'>('none')
  const [isLoadingDrawer, setIsLoadingDrawer] = useState(false)
  const [drawerError, setDrawerError] = useState<string | null>(null)
  const [submissionDetail, setSubmissionDetail] = useState<SubmissionAnalysisPayload | null>(null)
  const [studentReport, setStudentReport] = useState<StudentReportPayload | null>(null)
  const [visibleAtRiskCount, setVisibleAtRiskCount] = useState(5)

  useEffect(() => {
    setData(initialData)
    setVisibleAtRiskCount(5)
  }, [initialData])

  const selectedFilterValue =
    data.scope === 'assignment' && data.selected_assignment
      ? `assignment:${data.selected_assignment.id}`
      : data.scope === 'custom'
        ? 'custom'
        : 'all'

  async function handleScopeChange(value: string) {
    setScopeError(null)
    setIsLoadingScope(true)

    let filter: { assignmentId?: string; scope?: 'all' | 'custom' } = { scope: 'all' }
    if (value.startsWith('assignment:')) {
      filter = { assignmentId: value.slice('assignment:'.length) }
    } else if (value === 'custom') {
      filter = { scope: 'custom' }
    }

    const res = await getClassroomAnalytics(data.classroom.id, filter)
    setIsLoadingScope(false)

    if (!res.ok) {
      setScopeError(res.error)
      return
    }

    setData(res.data)
    setVisibleAtRiskCount(5)
    setDrawerMode('none')
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setDrawerMode('none')
      }
    }
    if (drawerMode !== 'none') {
      const previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      window.addEventListener('keydown', handleKeyDown)
      return () => {
        document.body.style.overflow = previousOverflow
        window.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [drawerMode])

  async function openSubmissionDrawer(submissionId: string) {
    setDrawerMode('submission')
    setIsLoadingDrawer(true)
    setDrawerError(null)
    setSubmissionDetail(null)

    const result = await getSubmissionAnalysis(submissionId)
    setIsLoadingDrawer(false)

    if (!result.ok) {
      setDrawerError(result.error)
      return
    }
    setSubmissionDetail(result.data)
  }

  async function openStudentDrawer(studentId: string) {
    setDrawerMode('student')
    setIsLoadingDrawer(true)
    setDrawerError(null)
    setStudentReport(null)

    const result = await getStudentReport(data.classroom.id, studentId)
    setIsLoadingDrawer(false)

    if (!result.ok) {
      setDrawerError(result.error)
      return
    }
    setStudentReport(result.data)
  }

  const weaknessChartData = useMemo(
    () =>
      data.top_weaknesses.slice(0, 8).map((item) => ({
        ...item,
        label: formatWeakness(item.weakness),
      })),
    [data.top_weaknesses]
  )

  const pieChartData = useMemo(
    () => data.error_distribution.filter((item) => item.count > 0),
    [data.error_distribution]
  )

  const assignmentChartData = useMemo(
    () =>
      (data.assignment_stats ?? []).map((a) => ({
        id: a.id,
        name: a.title.length > 24 ? `${a.title.slice(0, 22)}…` : a.title,
        fullTitle: a.title,
        laTimp: a.on_time_count,
        intarziere: a.late_count,
        inLucru: a.in_progress_count,
        nepredate: a.not_started_count,
      })),
    [data.assignment_stats]
  )

  function handleExportCsv() {
    const header = [
      'Elev',
      'Email',
      'Rezolvate',
      'Încercate',
      'Scor Mediu (%)',
      ...data.matrix.problems.map((p) => `${p.name} (/${p.max_score}p)`),
    ]

    const rows = data.matrix.rows.map((row) => [
      formatStudentName(row.student),
      row.student.email ?? '',
      row.solved_count,
      row.attempted_count,
      row.avg_score ?? '',
      ...row.cells.map((c) =>
        c.best_score !== null ? `${c.best_score}${c.submitted_late ? ' (întârziere)' : ''}` : '—'
      ),
    ])

    const csvLines = [
      header.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ]

    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    const suffix =
      data.scope === 'assignment' && data.selected_assignment
        ? `-${data.selected_assignment.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
        : ''
    link.download = `raport-${data.classroom.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${suffix}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const topWeakness = data.top_weaknesses[0] ?? null

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900">
      {/* Header */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/dashboard/classrooms/${data.classroom.id}`}
              className="text-sm font-medium text-zinc-500 hover:text-black print:hidden"
            >
              ← Înapoi la clasă
            </Link>
            <h1 className="text-lg font-bold tracking-tight">
              Analiză & Rapoarte AI — {data.classroom.name}
            </h1>
            <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
              {data.classroom.invite_code}
            </span>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg bg-black px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800"
            >
              Printează raport
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {/* Bara de filtrare context: Toata clasa / Tema specifica / Doar probleme custom */}
        {(data.assignments.length > 0 || data.custom_problems_count > 0) && (
          <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="analytics-scope-select"
                  className="text-xs font-semibold uppercase tracking-wide text-zinc-500"
                >
                  Context analiză:
                </label>
                <select
                  id="analytics-scope-select"
                  value={selectedFilterValue}
                  disabled={isLoadingScope}
                  onChange={(e) => void handleScopeChange(e.target.value)}
                  className="min-w-[260px] rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none disabled:opacity-60"
                >
                  <option value="all">
                    Toată clasa (toate temele și problemele)
                  </option>
                  {data.assignments.length > 0 && (
                    <optgroup label="Filtrează pe o temă specifică">
                      {data.assignments.map((a) => (
                        <option key={a.id} value={`assignment:${a.id}`}>
                          Temă: {a.title} ({a.problems_count}{' '}
                          {a.problems_count === 1 ? 'problemă' : 'probleme'} •{' '}
                          {a.target_students_count}{' '}
                          {a.target_students_count === 1 ? 'elev' : 'elevi'})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {data.custom_problems_count > 0 && (
                    <option value="custom">
                      Doar problemele custom ale clasei ({data.custom_problems_count})
                    </option>
                  )}
                </select>

                {isLoadingScope && (
                  <span className="text-xs text-zinc-500">Se recalculează statisticile...</span>
                )}
              </div>

              {data.scope !== 'all' && (
                <button
                  type="button"
                  disabled={isLoadingScope}
                  onClick={() => void handleScopeChange('all')}
                  className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100"
                >
                  ← Vezi toată clasa
                </button>
              )}
            </div>

            {scopeError && (
              <p className="text-xs font-medium text-rose-600" role="alert">
                {scopeError}
              </p>
            )}

            {data.scope === 'assignment' && data.selected_assignment && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-zinc-900">
                      {data.selected_assignment.title}
                    </span>
                    {data.selected_assignment.due_date && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          data.selected_assignment.is_overdue
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {data.selected_assignment.is_overdue ? 'Termen depășit' : 'În termen'} •{' '}
                        {new Date(data.selected_assignment.due_date).toLocaleDateString('ro-RO')}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        data.selected_assignment.assign_to_all
                          ? 'bg-zinc-200 text-zinc-700'
                          : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {data.selected_assignment.assign_to_all
                        ? `Toți elevii (${data.selected_assignment.target_students_count})`
                        : `Temă selectivă (${data.selected_assignment.target_students_count} elevi)`}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Statisticile, graficele și matricea de mai jos includ exclusiv submisiile
                    trimise după crearea acestei teme.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">
                    {data.selected_assignment.on_time_count} la timp
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">
                    {data.selected_assignment.late_count} cu întârziere
                  </span>
                  <span className="rounded-full bg-blue-100 px-2.5 py-1 text-blue-800">
                    {data.selected_assignment.in_progress_count} în lucru
                  </span>
                  <span className="rounded-full bg-zinc-200 px-2.5 py-1 text-zinc-700">
                    {data.selected_assignment.not_started_count} nepredate
                  </span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Randul 1: Carduri KPI */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              Elevi activi
            </p>
            <p className="mt-2 text-2xl font-bold text-zinc-900">
              {data.kpis.active_students_count}{' '}
              <span className="text-base font-medium text-zinc-400">
                / {data.kpis.students_count}
              </span>
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {data.kpis.total_submissions} submisii pe {data.kpis.problems_count} probleme
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              Rată de rezolvare
            </p>
            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {data.kpis.acceptance_rate}%
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Scor mediu: <strong className="text-zinc-800">{data.kpis.avg_score}%</strong>
              {data.kpis.self_correction_rate !== null && (
                <>
                  {' '}
                  • Auto-corectare:{' '}
                  <strong className="text-zinc-800">{data.kpis.self_correction_rate}%</strong>
                </>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              Cel mai vulnerabil concept
            </p>
            {topWeakness ? (
              <>
                <p
                  className={`mt-2 truncate text-xl font-bold ${
                    topWeakness.affected_percentage >= 40 ? 'text-rose-600' : 'text-amber-600'
                  }`}
                  title={formatWeakness(topWeakness.weakness)}
                >
                  {formatWeakness(topWeakness.weakness)}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {topWeakness.affected_students_count} elevi afectați (
                  {topWeakness.affected_percentage}%) • {topWeakness.occurrences} apariții
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-lg font-semibold text-zinc-400">Fără date AI încă</p>
                <p className="mt-1 text-xs text-zinc-500">
                  {data.kpis.completed_analyses_count} analize finalizate
                </p>
              </>
            )}
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              Încercări până la Accepted
            </p>
            <p className="mt-2 text-2xl font-bold text-zinc-900">
              {data.kpis.avg_attempts_to_accept !== null
                ? data.kpis.avg_attempts_to_accept
                : '—'}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Medie indicii Tutor AI:{' '}
              <strong className="text-zinc-800">{data.kpis.avg_tutor_hints_per_problem}</strong> /
              problemă
            </p>
          </div>
        </section>

        {/* Sectiune dedicata: Performanta pe Teme (vizibila in modul Toata clasa) */}
        {data.scope === 'all' && data.assignment_stats.length > 0 && (
          <section className="space-y-5 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Performanță pe Teme ({data.assignment_stats.length})
                </h2>
                <p className="text-xs text-zinc-500">
                  Compară rata de predare (la timp vs. întârziere), scorul mediu și lacunele AI pe
                  fiecare temă. Click pe „Analizează” pentru a filtra întregul dashboard pe o temă.
                </p>
              </div>
            </div>

            {assignmentChartData.length > 0 && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={assignmentChartData}
                    margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                    barCategoryGap="28%"
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#3f3f46' }} />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#71717a' }}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(113, 113, 122, 0.12)' }}
                      contentStyle={{
                        borderRadius: '0.75rem',
                        border: '1px solid #e4e4e7',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="laTimp" name="La timp" stackId="a" fill="#10b981" maxBarSize={72} />
                    <Bar dataKey="intarziere" name="Cu întârziere" stackId="a" fill="#f59e0b" maxBarSize={72} />
                    <Bar dataKey="inLucru" name="În lucru" stackId="a" fill="#60a5fa" maxBarSize={72} />
                    <Bar
                      dataKey="nepredate"
                      name="Nepredate"
                      stackId="a"
                      fill="#d4d4d8"
                      maxBarSize={72}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="py-2 pr-4 font-semibold">Temă</th>
                    <th className="px-3 py-2 font-semibold">Termen</th>
                    <th className="px-3 py-2 text-center font-semibold">Predări</th>
                    <th className="px-3 py-2 text-center font-semibold">Finalizare</th>
                    <th className="px-3 py-2 text-center font-semibold">Scor mediu</th>
                    <th className="px-3 py-2 font-semibold">Top lacune AI</th>
                    <th className="py-2 pl-3 text-right font-semibold print:hidden">Acțiune</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.assignment_stats.map((a) => (
                    <tr key={a.id} className="hover:bg-zinc-50/70">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-zinc-900">{a.title}</p>
                        <p className="text-[11px] text-zinc-400">
                          {a.problems_count}{' '}
                          {a.problems_count === 1 ? 'problemă' : 'probleme'} •{' '}
                          {a.assign_to_all
                            ? `Toți elevii (${a.target_students_count})`
                            : `${a.target_students_count} elevi selectați`}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        {a.due_date ? (
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              a.is_overdue
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {new Date(a.due_date).toLocaleDateString('ro-RO')}
                          </span>
                        ) : (
                          <span className="text-zinc-400">Fără termen</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-semibold">
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                            {a.on_time_count} la timp
                          </span>
                          {a.late_count > 0 && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                              {a.late_count} întârziere
                            </span>
                          )}
                          {a.in_progress_count > 0 && (
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-800">
                              {a.in_progress_count} în lucru
                            </span>
                          )}
                          {a.not_started_count > 0 && (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-600">
                              {a.not_started_count} nepredate
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-zinc-800">
                        {a.completion_rate}%
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-zinc-800">
                        {a.total_submissions > 0 ? `${a.avg_score}%` : '—'}
                      </td>
                      <td className="px-3 py-3">
                        {a.top_weaknesses.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {a.top_weaknesses.map((w) => (
                              <span
                                key={w}
                                className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700"
                              >
                                {formatWeakness(w)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right print:hidden">
                        <button
                          type="button"
                          disabled={isLoadingScope}
                          onClick={() => void handleScopeChange(`assignment:${a.id}`)}
                          className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 transition-colors hover:bg-zinc-100"
                        >
                          Analizează →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Randul 2: Grafice Recharts */}
        <section className="grid gap-6 lg:grid-cols-2">
          {/* BarChart Orizontal: Top Puncte Vulnerabile */}
          <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Top Puncte Vulnerabile ale Clasei
                </h2>
                <p className="text-xs text-zinc-500">
                  Procentul elevilor afectați (roșu ≥ 40%, galben ≥ 20%)
                </p>
              </div>
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600">
                {data.kpis.completed_analyses_count} analize AI
              </span>
            </div>

            {weaknessChartData.length === 0 ? (
              <div className="mt-6 flex h-64 items-center justify-center rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
                Nu există încă lacune agregate din analizele AI ale acestei clase. Ele apar
                automat după ce elevii trimit soluții și rulează worker-ul de analiză.
              </div>
            ) : (
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={weaknessChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      tickFormatter={(v: number) => `${v}%`}
                      tick={{ fontSize: 11, fill: '#71717a' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={135}
                      tick={{ fontSize: 11, fill: '#27272a' }}
                    />
                    <Tooltip
                      wrapperClassName="analytics-light-tooltip"
                      formatter={(value) => [`${String(value ?? 0)}% din elevi`, 'Impact']}
                      contentStyle={{
                        borderRadius: '0.5rem',
                        borderColor: '#e4e4e7',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="affected_percentage" radius={[0, 6, 6, 0]} barSize={20}>
                      {weaknessChartData.map((entry) => (
                        <Cell
                          key={entry.weakness}
                          fill={getWeaknessBarColor(entry.affected_percentage)}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* DonutChart: Distributia Tipurilor de Erori */}
          <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Distribuția Tipurilor de Rezultate & Erori
                </h2>
                <p className="text-xs text-zinc-500">
                  Total evaluări în clasă: {data.kpis.total_submissions}
                </p>
              </div>
            </div>

            {pieChartData.length === 0 ? (
              <div className="mt-6 flex h-64 items-center justify-center rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
                Nu există încă submisii înregistrate pentru această clasă.
              </div>
            ) : (
              <div className="mt-4 grid items-center gap-4 sm:grid-cols-2">
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieChartData}
                        dataKey="count"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={92}
                        paddingAngle={2}
                      >
                        {pieChartData.map((entry) => (
                          <Cell
                            key={entry.status}
                            fill={ERROR_COLORS[entry.status] ?? '#71717a'}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        wrapperClassName="analytics-light-tooltip"
                        formatter={(value, name) => [`${String(value ?? 0)} submisii`, String(name ?? '')]}
                        contentStyle={{
                          borderRadius: '0.5rem',
                          borderColor: '#e4e4e7',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2.5">
                  {data.error_distribution.map((item) => (
                    <div
                      key={item.status}
                      className="flex items-center justify-between rounded-lg border border-zinc-100 bg-zinc-50/80 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: ERROR_COLORS[item.status] ?? '#71717a' }}
                        />
                        <span className="font-medium text-zinc-800">{item.label}</span>
                      </div>
                      <span className="font-semibold text-zinc-900">
                        {item.count}{' '}
                        <span className="font-normal text-zinc-500">({item.percentage}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Panou: Unde sa insisti la urmatoarea ora + Elevi care necesita atentie */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-zinc-900">
              Unde să insiști la următoarea oră
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Sinteză automată din lacunele clasei și recomandările Agentului AI
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Top 3 concepte prioritare
                </h3>
                {data.teaching_recommendations.priority_weaknesses.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-400">
                    Nicio lacună prioritară identificată încă.
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {data.teaching_recommendations.priority_weaknesses.map((w) => (
                      <span
                        key={w.weakness}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                          w.affected_percentage >= 40
                            ? 'border-rose-200 bg-rose-50 text-rose-800'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {formatWeakness(w.weakness)}
                        <span className="text-[11px] font-normal opacity-80">
                          ({w.affected_percentage}%)
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Probleme cu rată scăzută de promovare
                </h3>
                {data.teaching_recommendations.hardest_problems.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-400">
                    Nu există probleme încercate încă.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {data.teaching_recommendations.hardest_problems.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-zinc-100 bg-zinc-50 px-3 py-2 text-xs"
                      >
                        <Link
                          href={`/dashboard/problems/${p.id}`}
                          className="font-medium text-zinc-900 hover:underline"
                        >
                          {p.name}
                        </Link>
                        <span className="font-semibold text-zinc-700">
                          {p.pass_rate}% promovare ({p.solved_students_count}/
                          {p.attempted_students_count})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {data.teaching_recommendations.ai_focus_highlights.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Recomandări recente ale Agentului AI
                  </h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-zinc-700">
                    {data.teaching_recommendations.ai_focus_highlights.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Elevi care necesită atenție
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Click pe un elev pentru raportul individual complet
                </p>
              </div>
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                {data.students_at_risk.length}
              </span>
            </div>

            {data.students_at_risk.length === 0 ? (
              <div className="mt-5 rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
                Nu există elevi marcați cu risc ridicat în acest moment.
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {data.students_at_risk.slice(0, visibleAtRiskCount).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => void openStudentDrawer(st.id)}
                    className="w-full rounded-lg border border-rose-200/70 bg-rose-50/40 p-3.5 text-left transition-colors hover:bg-rose-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-900">
                        {formatStudentName(st)}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                        Scor mediu: {st.avg_score}%
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-rose-800">{st.reasons.join(' • ')}</p>
                    {st.top_weaknesses.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {st.top_weaknesses.map((w) => (
                          <span
                            key={w}
                            className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 ring-1 ring-zinc-200"
                          >
                            {formatWeakness(w)}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                ))}

                {data.students_at_risk.length > 5 && (
                  <div className="flex items-center justify-between gap-2 pt-1 print:hidden">
                    {visibleAtRiskCount < data.students_at_risk.length ? (
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleAtRiskCount((prev) =>
                            Math.min(prev + 10, data.students_at_risk.length)
                          )
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100"
                      >
                        Afișează mai mulți (
                        {Math.min(10, data.students_at_risk.length - visibleAtRiskCount)} din{' '}
                        {data.students_at_risk.length - visibleAtRiskCount} rămași)
                      </button>
                    ) : null}

                    {visibleAtRiskCount > 5 && (
                      <button
                        type="button"
                        onClick={() => setVisibleAtRiskCount(5)}
                        className="shrink-0 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-100"
                      >
                        Restrânge
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Randul 3: Matrice Elevi x Probleme */}
        <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Matrice Elevi × Probleme
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Click pe numele elevului pentru raportul personal sau pe orice celulă colorată
                pentru cod, telemetrie și rezumat AI.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-100" />
                Accepted
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-amber-300 bg-amber-100" />
                Parțial
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-rose-300 bg-rose-100" />
                0p / Eșuat
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-zinc-200 bg-zinc-100" />
                Neîncercat
              </span>
            </div>
          </div>

          {data.matrix.rows.length === 0 || data.matrix.problems.length === 0 ? (
            <div className="mt-5 rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-8 text-center text-xs text-zinc-500">
              Adaugă probleme în clasă și invită elevi pentru a popula matricea de progres.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="sticky left-0 z-10 bg-white py-2.5 pr-4 font-semibold text-zinc-700">
                      Elev
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold text-zinc-700">
                      Progres
                    </th>
                    {data.matrix.problems.map((p) => (
                      <th
                        key={p.id}
                        className="min-w-[116px] px-2 py-2.5 text-center font-semibold text-zinc-700"
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span className="truncate" title={p.name}>
                            {p.name}
                          </span>
                          {p.is_public && (
                            <span className="shrink-0 rounded bg-blue-100 px-1 py-0.5 text-[9px] font-semibold text-blue-800">
                              Catalog
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-normal uppercase text-zinc-400">
                          {p.difficulty} • {p.max_score}p
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.matrix.rows.map((row) => (
                    <tr key={row.student.id} className="hover:bg-zinc-50/70">
                      <td className="sticky left-0 z-10 bg-white py-2.5 pr-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openStudentDrawer(row.student.id)}
                            className="text-left font-semibold text-zinc-900 hover:underline"
                          >
                            {formatStudentName(row.student)}
                          </button>
                          {row.assignment_status === 'on_time' && (
                            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-800">
                              La timp
                            </span>
                          )}
                          {row.assignment_status === 'late' && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                              Cu întârziere
                            </span>
                          )}
                        </div>
                        {row.student.email && (
                          <div className="text-[11px] text-zinc-400">{row.student.email}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="font-semibold text-zinc-800">
                          {row.solved_count}/{data.matrix.problems.length}
                        </span>
                        <div className="text-[10px] text-zinc-400">
                          {data.matrix.problems.length > 0
                            ? `${Math.round((row.solved_count / data.matrix.problems.length) * 100)}% complet`
                            : '0% complet'}
                        </div>
                      </td>
                      {row.cells.map((cell) => {
                        const cellStyles =
                          cell.status === 'accepted' && cell.submitted_late
                            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            : cell.status === 'accepted'
                              ? 'border-emerald-200 bg-emerald-100 text-emerald-900 hover:bg-emerald-200/80'
                              : cell.status === 'partial'
                                ? 'border-amber-200 bg-amber-100 text-amber-900 hover:bg-amber-200/80'
                                : cell.status === 'failed'
                                  ? 'border-rose-200 bg-rose-100 text-rose-900 hover:bg-rose-200/80'
                                  : 'border-zinc-200 bg-zinc-100 text-zinc-400 cursor-default'

                        return (
                          <td key={cell.problem_id} className="px-2 py-2 text-center">
                            {cell.latest_submission_id ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void openSubmissionDrawer(cell.latest_submission_id!)
                                }
                                className={`relative w-full rounded-lg border px-2 py-2 text-center transition-colors ${cellStyles}`}
                              >
                                <div className="font-bold">
                                  {cell.best_score}p
                                </div>
                                <div className="text-[10px] opacity-80">
                                  {cell.attempts_count}{' '}
                                  {cell.attempts_count === 1 ? 'încercare' : 'încercări'}
                                  {cell.submitted_late ? ' • întârziere' : ''}
                                </div>
                                {cell.analysis_status === 'completed' && (
                                  <span
                                    title="Analiză AI disponibilă"
                                    className="absolute right-1 top-1 rounded bg-black/80 px-1 text-[9px] font-bold text-white"
                                  >
                                    AI
                                  </span>
                                )}
                              </button>
                            ) : (
                              <div
                                className={`w-full rounded-lg border px-2 py-2.5 text-center ${cellStyles}`}
                              >
                                —
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Randul 4: Performanta detaliata pe problema */}
        {data.problem_stats.length > 0 && (
          <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-zinc-900">Performanță pe Problemă</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="pb-2.5 pr-4 font-semibold">Problemă</th>
                    <th className="pb-2.5 pr-4 font-semibold">Dificultate</th>
                    <th className="pb-2.5 pr-4 font-semibold">Încercată / Rezolvată</th>
                    <th className="pb-2.5 pr-4 font-semibold">Medie încercări</th>
                    <th className="pb-2.5 pr-4 font-semibold">Timp mediu</th>
                    <th className="pb-2.5 font-semibold">Top 2 lacune</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.problem_stats.map((p) => (
                    <tr key={p.id} className="hover:bg-zinc-50">
                      <td className="py-3 pr-4 font-semibold text-zinc-900">
                        <Link
                          href={`/dashboard/problems/${p.id}`}
                          className="hover:underline"
                        >
                          {p.name}
                        </Link>
                      </td>
                      <td className="py-3 pr-4 uppercase text-zinc-600">{p.difficulty}</td>
                      <td className="py-3 pr-4 text-zinc-700">
                        {p.solved_students_count} / {p.attempted_students_count}{' '}
                        <span className="text-zinc-400">({p.pass_rate}%)</span>
                      </td>
                      <td className="py-3 pr-4 text-zinc-700">
                        {p.attempted_students_count > 0 ? p.avg_attempts : '—'}
                      </td>
                      <td className="py-3 pr-4 text-zinc-700">
                        {formatDuration(p.avg_duration_sec)}
                      </td>
                      <td className="py-3">
                        {p.top_weaknesses.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {p.top_weaknesses.map((w) => (
                              <span
                                key={w}
                                className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700"
                              >
                                {formatWeakness(w)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Slide-over Drawer pentru Analiza Submisie / Raport Elev */}
      {drawerMode !== 'none' && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px] print:hidden"
          onClick={() => setDrawerMode('none')}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
              <h2 className="text-base font-bold text-zinc-900">
                {drawerMode === 'submission'
                  ? 'Detalii Submisie, Telemetrie & Analiză AI'
                  : 'Raport Individual Elev'}
              </h2>
              <button
                type="button"
                onClick={() => setDrawerMode('none')}
                className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
              >
                Închide (Esc)
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {isLoadingDrawer && (
                <div className="space-y-3">
                  <div className="h-24 animate-pulse rounded-xl bg-zinc-100" />
                  <div className="h-32 animate-pulse rounded-xl bg-zinc-100" />
                  <div className="h-48 animate-pulse rounded-xl bg-zinc-100" />
                </div>
              )}

              {drawerError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {drawerError}
                </div>
              )}

              {/* Continut Drawer Submisie */}
              {drawerMode === 'submission' && submissionDetail && (
                <SubmissionAnalysisView detail={submissionDetail} />
              )}

              {/* Continut Drawer Raport Elev */}
              {drawerMode === 'student' && studentReport && (
                <StudentReportView
                  report={studentReport}
                  onInspectSubmission={(subId) => void openSubmissionDrawer(subId)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SubmissionAnalysisView({ detail }: { detail: SubmissionAnalysisPayload }) {
  const telemetry = detail.submission.telemetry ?? {}
  const durationSec =
    typeof telemetry.session_duration_sec === 'number'
      ? telemetry.session_duration_sec
      : typeof telemetry.session_elapsed_seconds === 'number'
        ? telemetry.session_elapsed_seconds
        : null
  const activeTypingSec =
    typeof telemetry.active_typing_sec === 'number' ? telemetry.active_typing_sec : null
  const maxPauseSec =
    typeof telemetry.max_pause_sec === 'number' ? telemetry.max_pause_sec : null
  const pasteEvents =
    typeof telemetry.paste_events_count === 'number' ? telemetry.paste_events_count : 0
  const submitAttempts =
    typeof telemetry.submit_attempts === 'number'
      ? telemetry.submit_attempts
      : typeof telemetry.attempts_in_session === 'number'
        ? telemetry.attempts_in_session
        : null
  const timeline = Array.isArray(telemetry.error_timeline)
    ? (telemetry.error_timeline as Array<{
        at_sec?: number
        type?: string
        summary?: string
        passed?: number
        total?: number
      }>)
    : []

  const independenceMeta = detail.analysis?.independence_level
    ? INDEPENDENCE_META[detail.analysis.independence_level]
    : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
        <div>
          <p className="text-sm font-bold text-zinc-900">
            {detail.student ? formatStudentName(detail.student) : 'Elev'} — {detail.problem.name}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            Trimis la {new Date(detail.submission.created_at).toLocaleString('ro-RO')} • Limbaj:{' '}
            <span className="uppercase">{detail.submission.coding_language}</span>
          </p>
        </div>
        <div className="text-right">
          <span className="rounded-full bg-zinc-900 px-3 py-1 text-xs font-semibold text-white">
            {detail.submission.status} • {detail.submission.score}p
          </span>
        </div>
      </div>

      {/* Rezumat Agent Asincron AI */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-zinc-900">Rezumat Agent AI</h3>
          {detail.analysis && (
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-zinc-700">
              {detail.analysis.status}
            </span>
          )}
        </div>

        {!detail.analysis ? (
          <p className="mt-2 text-xs text-zinc-500">
            Această submisie nu are încă o analiză AI generată (analiza pornește automat la
            Accepted sau după 3 încercări eșuate).
          </p>
        ) : detail.analysis.status === 'pending' ? (
          <p className="mt-2 text-xs text-amber-700">
            Analiza AI este în coadă (`pending`). Pornește `php artisan queue:work` pentru a o
            procesa.
          </p>
        ) : detail.analysis.status === 'failed' ? (
          <p className="mt-2 text-xs text-rose-700">
            Generarea analizei AI a eșuat. Verifică cheia API și logurile worker-ului.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            <p className="text-sm leading-relaxed text-zinc-800">
              {detail.analysis.teacher_summary}
            </p>

            <div className="flex flex-wrap gap-2 text-[11px]">
              {independenceMeta && (
                <span className={`rounded-full border px-2.5 py-0.5 font-semibold ${independenceMeta.className}`}>
                  {independenceMeta.label}
                </span>
              )}
              <span
                className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                  detail.analysis.self_correction_observed
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                }`}
              >
                {detail.analysis.self_correction_observed
                  ? 'Auto-corectare observată'
                  : 'Fără auto-corectare detectată'}
              </span>
              {detail.analysis.error_pattern && (
                <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 font-medium text-zinc-700">
                  Tipar: {ERROR_PATTERN_LABELS[detail.analysis.error_pattern] ?? detail.analysis.error_pattern}
                </span>
              )}
            </div>

            {detail.analysis.weaknesses.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase text-zinc-500">
                  Puncte vulnerabile identificate
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {detail.analysis.weaknesses.map((w) => (
                    <span
                      key={w}
                      className="rounded-md bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800 ring-1 ring-rose-200"
                    >
                      {formatWeakness(w)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {detail.analysis.recommended_focus && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                <strong>Recomandare pentru profesor:</strong> {detail.analysis.recommended_focus}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Telemetria Sesiunii */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <h3 className="text-sm font-bold text-zinc-900">Telemetrie Sesiune</h3>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-zinc-50 p-3 text-xs">
            <p className="text-zinc-500">Durată sesiune</p>
            <p className="mt-1 font-bold text-zinc-900">{formatDuration(durationSec)}</p>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3 text-xs">
            <p className="text-zinc-500">Tastare activă</p>
            <p className="mt-1 font-bold text-zinc-900">{formatDuration(activeTypingSec)}</p>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3 text-xs">
            <p className="text-zinc-500">Pauză maximă</p>
            <p className="mt-1 font-bold text-zinc-900">{formatDuration(maxPauseSec)}</p>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3 text-xs">
            <p className="text-zinc-500">Încercări sesiune</p>
            <p className="mt-1 font-bold text-zinc-900">{submitAttempts ?? '—'}</p>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3 text-xs">
            <p className="text-zinc-500">Indicii Tutor AI</p>
            <p className="mt-1 font-bold text-zinc-900">
              {detail.tutor_session?.hints_given_count ?? 0}
            </p>
          </div>
          <div className="rounded-lg bg-zinc-50 p-3 text-xs">
            <p className="text-zinc-500">Paste-uri mari</p>
            <p
              className={`mt-1 font-bold ${
                pasteEvents > 0 ? 'text-amber-700' : 'text-zinc-900'
              }`}
            >
              {pasteEvents}
            </p>
          </div>
        </div>

        {timeline.length > 0 && (
          <div className="mt-4">
            <p className="text-[11px] font-semibold uppercase text-zinc-500">
              Cronologie evaluări
            </p>
            <div className="mt-2 space-y-1.5">
              {timeline.map((ev, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-100 bg-zinc-50 px-3 py-1.5 text-xs"
                >
                  <span className="font-mono text-[11px] text-zinc-500">
                    +{formatDuration(ev.at_sec ?? 0)}
                  </span>
                  <span className="font-semibold text-zinc-800">{ev.type}</span>
                  <span className="text-zinc-500">
                    {ev.summary
                      ? ev.summary
                      : ev.passed != null && ev.total != null
                        ? `${ev.passed}/${ev.total} teste`
                        : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Conversatie Tutor AI (daca exista) */}
      {detail.tutor_messages.length > 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <h3 className="text-sm font-bold text-zinc-900">
            Istoric Tutor AI ({detail.tutor_messages.length} mesaje)
          </h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
            {detail.tutor_messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg p-2.5 ${
                  m.sender === 'student'
                    ? 'bg-zinc-900 text-white'
                    : 'border border-zinc-200 bg-zinc-50 text-zinc-800'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] opacity-75">
                  <span className="font-semibold uppercase">
                    {m.sender === 'student'
                      ? 'Elev'
                      : `Tutor AI (Nivel ${m.hint_level ?? '?'})`}
                  </span>
                  {m.helpful !== null && <span>{m.helpful ? '👍 Util' : '👎 Neutil'}</span>}
                </div>
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cod sursa elev */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <h3 className="text-sm font-bold text-zinc-900">Cod sursă trimis</h3>
        <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-zinc-950 p-4 font-mono text-xs text-zinc-100">
          {detail.submission.source_code}
        </pre>
      </div>
    </div>
  )
}

function StudentReportView({
  report,
  onInspectSubmission,
}: {
  report: StudentReportPayload
  onInspectSubmission: (submissionId: string) => void
}) {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
        <p className="text-base font-bold text-zinc-900">{formatStudentName(report.student)}</p>
        <p className="text-xs text-zinc-500">{report.student.email}</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-white p-2.5 text-xs ring-1 ring-zinc-200">
            <p className="text-zinc-500">Rezolvate</p>
            <p className="mt-0.5 font-bold text-zinc-900">
              {report.summary.solved_problems}/{report.summary.total_problems}
            </p>
          </div>
          <div className="rounded-lg bg-white p-2.5 text-xs ring-1 ring-zinc-200">
            <p className="text-zinc-500">Scor mediu</p>
            <p className="mt-0.5 font-bold text-zinc-900">{report.summary.avg_score}%</p>
          </div>
          <div className="rounded-lg bg-white p-2.5 text-xs ring-1 ring-zinc-200">
            <p className="text-zinc-500">Indicii Tutor</p>
            <p className="mt-0.5 font-bold text-zinc-900">{report.summary.total_hints_used}</p>
          </div>
          <div className="rounded-lg bg-white p-2.5 text-xs ring-1 ring-zinc-200">
            <p className="text-zinc-500">Auto-corectare</p>
            <p className="mt-0.5 font-bold text-zinc-900">
              {report.summary.self_correction_rate !== null
                ? `${report.summary.self_correction_rate}%`
                : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Profil lacune personale */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <h3 className="text-sm font-bold text-zinc-900">Profil lacune personale</h3>
        {report.weaknesses.length === 0 ? (
          <p className="mt-2 text-xs text-zinc-500">
            Nu au fost detectate lacune recurente pentru acest elev încă.
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {report.weaknesses.map((w) => (
              <span
                key={w.weakness}
                className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-800"
              >
                {formatWeakness(w.weakness)} × {w.occurrences}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Istoric probleme */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <h3 className="text-sm font-bold text-zinc-900">Probleme încercate / rezolvate</h3>
        <div className="mt-3 space-y-2">
          {report.problem_history.map((item) => (
            <div
              key={item.problem_id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs"
            >
              <div>
                <p className="font-semibold text-zinc-900">{item.problem_name}</p>
                <p className="text-[11px] text-zinc-500">
                  {item.attempts_count} încercări •{' '}
                  {item.best_score !== null ? `${item.best_score}/${item.max_score}p` : 'Neîncercat'}
                </p>
              </div>
              {item.latest_submission_id ? (
                <button
                  type="button"
                  onClick={() => onInspectSubmission(item.latest_submission_id!)}
                  className="rounded-lg bg-black px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800"
                >
                  Vezi analiza AI
                </button>
              ) : (
                <span className="text-[11px] text-zinc-400">Neîncercat</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Ultimele rezumate AI */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <h3 className="text-sm font-bold text-zinc-900">Ultimele rezumate generate de AI</h3>
        {report.recent_analyses.length === 0 ? (
          <p className="mt-2 text-xs text-zinc-500">Nu există rezumate AI finalizate încă.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {report.recent_analyses.map((a) => (
              <div
                key={a.submission_id}
                className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-zinc-900">{a.problem_name}</span>
                  <button
                    type="button"
                    onClick={() => onInspectSubmission(a.submission_id)}
                    className="font-semibold text-zinc-700 hover:underline"
                  >
                    Detalii →
                  </button>
                </div>
                <p className="mt-1.5 leading-relaxed text-zinc-700">{a.teacher_summary}</p>
                {a.recommended_focus && (
                  <p className="mt-1.5 text-[11px] font-medium text-emerald-800">
                    Focus: {a.recommended_focus}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
