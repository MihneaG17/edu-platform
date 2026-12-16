'use client'

import Link from 'next/link'
import { type ChangeEvent, type FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import ProblemForm, { type EditableProblem } from './ProblemForm'
import {
  createAssignmentAction,
  createMaterialAction,
  deleteAssignmentAction,
  deleteMaterialAction,
  deleteProblemAction,
  type AssignmentRecord,
  type CatalogProblemOption,
  type ClassroomMaterialRecord,
} from './actions'

export type StudentSummary = {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
}

type ClassroomWorkspaceProps = {
  classroomId: string
  isTeacher: boolean
  problems: EditableProblem[]
  students: StudentSummary[]
  assignments: AssignmentRecord[]
  materials: ClassroomMaterialRecord[]
  catalogProblems: CatalogProblemOption[]
}

export default function ClassroomWorkspace({
  classroomId,
  isTeacher,
  problems,
  students,
  assignments,
  materials: initialMaterials,
  catalogProblems,
}: ClassroomWorkspaceProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'work' | 'materials' | 'students'>('work')
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Problem CRUD state
  const [showCreateProblem, setShowCreateProblem] = useState(false)
  const [editingProblem, setEditingProblem] = useState<EditableProblem | null>(null)

  // Assignment form state
  const [showCreateAssignment, setShowCreateAssignment] = useState(false)
  const [assignTitle, setAssignTitle] = useState('')
  const [assignDesc, setAssignDesc] = useState('')
  const [assignDue, setAssignDue] = useState('')
  const [selectedProblemIds, setSelectedProblemIds] = useState<string[]>([])
  const [isSavingAssignment, setIsSavingAssignment] = useState(false)

  // Study materials state
  const [materials, setMaterials] = useState<ClassroomMaterialRecord[]>(initialMaterials)
  const [readingMaterial, setReadingMaterial] = useState<ClassroomMaterialRecord | null>(null)
  const [matTitle, setMatTitle] = useState('')
  const [matContent, setMatContent] = useState('')
  const [isSavingMaterial, setIsSavingMaterial] = useState(false)

  function showSuccessToast(msg: string) {
    setError(null)
    setToast(msg)
    window.setTimeout(() => setToast(null), 4000)
  }

  function toggleProblemId(id: string) {
    setSelectedProblemIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  async function handleCreateAssignment(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (selectedProblemIds.length === 0) {
      setError('Selectează cel puțin o problemă pentru temă (din clasă sau din catalog).')
      return
    }

    setIsSavingAssignment(true)
    const res = await createAssignmentAction(classroomId, {
      title: assignTitle.trim(),
      description: assignDesc.trim(),
      due_date: assignDue ? new Date(assignDue).toISOString() : null,
      problem_ids: selectedProblemIds,
    })
    setIsSavingAssignment(false)

    if (!res.ok) {
      setError(res.error)
      return
    }

    setAssignTitle('')
    setAssignDesc('')
    setAssignDue('')
    setSelectedProblemIds([])
    setShowCreateAssignment(false)
    showSuccessToast('Tema a fost creată.')
    router.refresh()
  }

  async function handleDeleteAssignment(id: string) {
    if (!window.confirm('Sigur vrei să ștergi această temă?')) return
    const res = await deleteAssignmentAction(classroomId, id)
    if (!res.ok) {
      setError(res.error)
      return
    }
    showSuccessToast('Tema a fost ștearsă.')
    router.refresh()
  }

  async function handleDeleteProblem(id: string) {
    if (!window.confirm('Sigur vrei să ștergi această problemă și toate submisiile ei?')) return
    const res = await deleteProblemAction(classroomId, id)
    if (!res.ok) {
      setError(res.error)
      return
    }
    showSuccessToast('Problema a fost ștearsă.')
    router.refresh()
  }

  async function handleMaterialFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setMatContent(text)
    if (!matTitle.trim()) {
      setMatTitle(file.name.replace(/\.(txt|md)$/i, ''))
    }
  }

  async function handleCreateMaterial(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!matTitle.trim() || !matContent.trim()) {
      setError('Completează titlul și conținutul materialului.')
      return
    }

    setIsSavingMaterial(true)
    const res = await createMaterialAction(classroomId, {
      title: matTitle.trim(),
      content_text: matContent.trim(),
    })
    setIsSavingMaterial(false)

    if (!res.ok) {
      setError(res.error)
      return
    }

    setMaterials((prev) => [res.material, ...prev])
    setMatTitle('')
    setMatContent('')
    showSuccessToast(
      `Material adăugat (${res.indexing.chunks_created} fragmente${
        res.indexing.chunks_embedded > 0 ? ', indexat vectorial RAG' : ''
      }).`
    )
  }

  async function handleDeleteMaterial(materialId: string) {
    if (!window.confirm('Sigur vrei să ștergi acest material de studiu?')) return
    const res = await deleteMaterialAction(classroomId, materialId)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setMaterials((prev) => prev.filter((m) => m.id !== materialId))
    if (readingMaterial?.id === materialId) {
      setReadingMaterial(null)
    }
    showSuccessToast('Materialul a fost șters.')
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="text-emerald-100">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* 3 Tab-uri curate */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('work')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'work'
              ? 'bg-zinc-900 text-white'
              : 'bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-100'
          }`}
        >
          Teme &amp; Probleme ({assignments.length + problems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('materials')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'materials'
              ? 'bg-zinc-900 text-white'
              : 'bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-100'
          }`}
        >
          Materiale de studiu ({materials.length})
        </button>
        {isTeacher && (
          <button
            type="button"
            onClick={() => setActiveTab('students')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'students'
                ? 'bg-zinc-900 text-white'
                : 'bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-100'
            }`}
          >
            Elevi &amp; Analiză ({students.length})
          </button>
        )}
      </div>

      {/* TAB 1: Teme & Probleme */}
      {activeTab === 'work' && (
        <div className="space-y-8">
          {/* Sectiune Teme (Assignments) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Teme asignate ({assignments.length})</h2>
                <p className="text-xs text-zinc-500">
                  Grupuri de probleme cu termen limită (din catalogul public și/sau probleme custom)
                </p>
              </div>
              {isTeacher && (
                <button
                  type="button"
                  onClick={() => setShowCreateAssignment((prev) => !prev)}
                  className="rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  {showCreateAssignment ? 'Închide formularul' : '+ Creează temă'}
                </button>
              )}
            </div>

            {isTeacher && showCreateAssignment && (
              <form
                onSubmit={handleCreateAssignment}
                className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm"
              >
                <h3 className="text-sm font-bold text-zinc-900">Temă nouă</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">Titlu temă *</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={assignTitle}
                      onChange={(e) => setAssignTitle(e.target.value)}
                      placeholder="Ex: Tema 1 — Tablouri & Primalitate"
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700">
                      Termen limită (opțional)
                    </label>
                    <input
                      type="datetime-local"
                      value={assignDue}
                      onChange={(e) => setAssignDue(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Descriere (opțional)
                  </label>
                  <textarea
                    rows={2}
                    value={assignDesc}
                    onChange={(e) => setAssignDesc(e.target.value)}
                    placeholder="Indicații pentru elevi..."
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  {/* Selector probleme custom ale clasei */}
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5">
                    <p className="text-xs font-semibold text-zinc-800">
                      Probleme custom ale clasei ({problems.length})
                    </p>
                    <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
                      {problems.length === 0 ? (
                        <p className="text-xs text-zinc-400">Nu există probleme custom încă.</p>
                      ) : (
                        problems.map((p) => (
                          <label
                            key={p.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded bg-white px-2.5 py-1.5 text-xs ring-1 ring-zinc-200 hover:bg-zinc-100"
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedProblemIds.includes(p.id)}
                                onChange={() => toggleProblemId(p.id)}
                              />
                              <span className="font-medium text-zinc-900">{p.name}</span>
                            </span>
                            <span className="text-[10px] uppercase text-zinc-500">
                              {p.difficulty}
                            </span>
                          </label>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Selector probleme din Catalogul Public */}
                  <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5">
                    <p className="text-xs font-semibold text-blue-900">
                      Adaugă din Catalogul Public ({catalogProblems.length})
                    </p>
                    <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
                      {catalogProblems.length === 0 ? (
                        <p className="text-xs text-zinc-400">Catalogul public nu este populat.</p>
                      ) : (
                        catalogProblems.map((p) => (
                          <label
                            key={p.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded bg-white px-2.5 py-1.5 text-xs ring-1 ring-blue-100 hover:bg-blue-50/50"
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedProblemIds.includes(p.id)}
                                onChange={() => toggleProblemId(p.id)}
                              />
                              <span>
                                <span className="font-medium text-zinc-900">{p.name}</span>
                                {p.lesson?.grade && (
                                  <span className="ml-1.5 text-[10px] text-zinc-500">
                                    ({p.lesson.grade})
                                  </span>
                                )}
                              </span>
                            </span>
                            <span className="text-[10px] uppercase text-zinc-500">
                              {p.difficulty}
                            </span>
                          </label>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-zinc-500">
                    Selectate: <strong>{selectedProblemIds.length}</strong> probleme
                  </span>
                  <button
                    type="submit"
                    disabled={isSavingAssignment}
                    className="rounded-lg bg-black px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {isSavingAssignment ? 'Se creează...' : 'Publică tema'}
                  </button>
                </div>
              </form>
            )}

            {assignments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-center text-xs text-zinc-500">
                Nu există teme create încă în această clasă.
              </div>
            ) : (
              <div className="space-y-4">
                {assignments.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-zinc-900">{a.title}</h3>
                          {a.due_date && (
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                a.is_overdue
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {a.is_overdue ? 'Termen depășit' : 'În termen'} •{' '}
                              {new Date(a.due_date).toLocaleDateString('ro-RO')}
                            </span>
                          )}
                        </div>
                        {a.description && (
                          <p className="mt-1 text-xs text-zinc-600">{a.description}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs">
                        {isTeacher ? (
                          <>
                            <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-700">
                              {a.completed_students_count}/{a.students_count} elevi au finalizat
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAssignment(a.id)}
                              className="text-rose-600 hover:underline"
                            >
                              Șterge
                            </button>
                          </>
                        ) : (
                          <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-700">
                            {a.viewer_solved_count}/{a.total_problems} rezolvate
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {a.problems.map((p) => (
                        <Link
                          key={p.id}
                          href={`/dashboard/problems/${p.id}`}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                            p.solved
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                              : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-zinc-400 hover:bg-white'
                          }`}
                        >
                          <span>{p.name}</span>
                          {p.is_public && (
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">
                              Catalog
                            </span>
                          )}
                          {p.solved && <span className="font-bold text-emerald-700">✓</span>}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Sectiune Probleme custom ale clasei */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                Problemele clasei ({problems.length})
              </h2>
              {isTeacher && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingProblem(null)
                    setShowCreateProblem((prev) => !prev)
                  }}
                  className="rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  {showCreateProblem && !editingProblem
                    ? 'Închide formularul'
                    : '+ Adaugă problemă custom'}
                </button>
              )}
            </div>

            {isTeacher && (showCreateProblem || editingProblem) && (
              <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
                <h3 className="mb-4 text-sm font-bold text-zinc-900">
                  {editingProblem
                    ? `Editează problema: ${editingProblem.name}`
                    : 'Creează o problemă nouă'}
                </h3>
                <ProblemForm
                  key={editingProblem?.id ?? 'new'}
                  classroomId={classroomId}
                  initialProblem={editingProblem}
                  onSaved={(msg) => {
                    setShowCreateProblem(false)
                    setEditingProblem(null)
                    showSuccessToast(msg)
                    router.refresh()
                  }}
                  onCancel={() => {
                    setShowCreateProblem(false)
                    setEditingProblem(null)
                  }}
                />
              </div>
            )}

            {problems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
                Nu există probleme custom adăugate încă în această clasă.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {problems.map((problem) => (
                  <div
                    key={problem.id}
                    className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm transition-colors hover:border-zinc-400"
                  >
                    <Link href={`/dashboard/problems/${problem.id}`} className="block">
                      <div className="flex items-start justify-between gap-3">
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

                    {isTeacher && (
                      <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs">
                        <span className="text-zinc-400">
                          {problem.test_cases?.length ?? 0} teste configurate
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProblem(problem)
                              setShowCreateProblem(true)
                            }}
                            className="font-semibold text-zinc-700 hover:text-black hover:underline"
                          >
                            Editează
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProblem(problem.id)}
                            className="font-semibold text-rose-600 hover:underline"
                          >
                            Șterge
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Materiale de studiu (RAG pgvector) */}
      {activeTab === 'materials' && (
        <div className="space-y-6">
          {isTeacher && (
            <form
              onSubmit={handleCreateMaterial}
              className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm"
            >
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Încarcă material de studiu (folosit și de Tutorul AI prin RAG)
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Poți scrie direct lecția în format text/Markdown sau poți încărca un fișier `.txt`
                  / `.md`. Materialul este împărțit automat în fragmente și indexat vectorial.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Titlu material *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={matTitle}
                    onChange={(e) => setMatTitle(e.target.value)}
                    placeholder="Ex: Căutarea binară și complexitatea logaritmică"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Încarcă fișier (.txt / .md) — opțional
                  </label>
                  <input
                    type="file"
                    accept=".txt,.md,text/plain,text/markdown"
                    onChange={(e) => void handleMaterialFileChange(e)}
                    className="mt-1 block w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Conținut lecție (Text / Markdown) *
                </label>
                <textarea
                  rows={5}
                  required
                  value={matContent}
                  onChange={(e) => setMatContent(e.target.value)}
                  placeholder="Scrie explicațiile teoretice, reguli, exemple și capcane frecvente..."
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSavingMaterial}
                  className="rounded-lg bg-black px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isSavingMaterial ? 'Se salvează și indexează...' : '+ Salvează material'}
                </button>
              </div>
            </form>
          )}

          {materials.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
              Nu există materiale de studiu încărcate în această clasă încă.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {materials.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-zinc-900">{m.title}</h3>
                      {m.chunks_count != null && m.chunks_count > 0 && (
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                          RAG • {m.chunks_count} fragmente
                        </span>
                      )}
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-zinc-600">
                      {m.content_text}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setReadingMaterial(m)}
                      className="font-semibold text-zinc-900 hover:underline"
                    >
                      Citește materialul →
                    </button>
                    {isTeacher && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMaterial(m.id)}
                        className="font-semibold text-rose-600 hover:underline"
                      >
                        Șterge
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Elevi & Analiză (Profesor) */}
      {activeTab === 'students' && isTeacher && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Dashboard Analitic &amp; Rapoarte AI
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Vezi graficele cu punctele vulnerabile ale clasei, distribuția erorilor, matricea
                Elevi × Probleme și rezumatele generate de Agentul AI.
              </p>
            </div>
            <Link
              href={`/dashboard/classrooms/${classroomId}/analytics`}
              className="rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Deschide Analiza AI →
            </Link>
          </div>

          <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-zinc-900">
              Elevi înscriși ({students.length})
            </h3>
            {students.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500">
                Niciun elev nu s-a înscris încă în această clasă.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-zinc-100">
                {students.map((st) => (
                  <li key={st.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-medium text-zinc-900">
                      {[st.first_name, st.last_name].filter(Boolean).join(' ') || 'Elev'}
                    </span>
                    <span className="text-xs text-zinc-500">{st.email}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Modal citire material */}
      {readingMaterial && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setReadingMaterial(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
              <h3 className="text-base font-bold text-zinc-900">{readingMaterial.title}</h3>
              <button
                type="button"
                onClick={() => setReadingMaterial(null)}
                className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
              >
                Închide
              </button>
            </div>
            <div className="flex-1 overflow-y-auto whitespace-pre-wrap p-6 text-sm leading-relaxed text-zinc-800">
              {readingMaterial.content_text}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
