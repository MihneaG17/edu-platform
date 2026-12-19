'use client'

import Link from 'next/link'
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import ConfirmModal from '../../../components/ConfirmModal'
import ProblemForm, { type EditableProblem } from './ProblemForm'
import {
  createAssignmentAction,
  createMaterialAction,
  deleteAssignmentAction,
  deleteMaterialAction,
  deleteProblemAction,
  removeStudentAction,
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
  students: initialStudents,
  assignments: initialAssignments,
  materials: initialMaterials,
  catalogProblems,
}: ClassroomWorkspaceProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'work' | 'materials' | 'students'>('work')
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [students, setStudents] = useState<StudentSummary[]>(initialStudents)
  const [assignments, setAssignments] = useState<AssignmentRecord[]>(initialAssignments)

  useEffect(() => {
    setStudents(initialStudents)
  }, [initialStudents])

  useEffect(() => {
    setAssignments(initialAssignments)
  }, [initialAssignments])

  // Problem CRUD state
  const [showCreateProblem, setShowCreateProblem] = useState(false)
  const [editingProblem, setEditingProblem] = useState<EditableProblem | null>(null)

  // Assignment form state
  const [showCreateAssignment, setShowCreateAssignment] = useState(false)
  const [expandedAssignmentIds, setExpandedAssignmentIds] = useState<string[]>([])
  const [assignTitle, setAssignTitle] = useState('')
  const [assignDesc, setAssignDesc] = useState('')
  const [assignDue, setAssignDue] = useState('')
  const [assignToAll, setAssignToAll] = useState(true)
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([])
  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false)
  const [studentSearch, setStudentSearch] = useState('')
  const studentDropdownRef = useRef<HTMLDivElement | null>(null)
  const [selectedProblemIds, setSelectedProblemIds] = useState<string[]>([])
  const [isSavingAssignment, setIsSavingAssignment] = useState(false)

  // Study materials state
  const [materials, setMaterials] = useState<ClassroomMaterialRecord[]>(initialMaterials)
  const [readingMaterial, setReadingMaterial] = useState<ClassroomMaterialRecord | null>(null)
  const [matTitle, setMatTitle] = useState('')
  const [matContent, setMatContent] = useState('')
  const [matFile, setMatFile] = useState<File | null>(null)
  const materialFileInputRef = useRef<HTMLInputElement | null>(null)
  const [isSavingMaterial, setIsSavingMaterial] = useState(false)

  // Student row action menu state
  const [openStudentMenuId, setOpenStudentMenuId] = useState<string | null>(null)
  const studentMenuRef = useRef<HTMLDivElement | null>(null)

  // Integrated delete confirmation modal state
  const [pendingDelete, setPendingDelete] = useState<
    | { type: 'problem'; id: string; name: string }
    | { type: 'assignment'; id: string; name: string }
    | { type: 'material'; id: string; name: string }
    | { type: 'student'; id: string; name: string }
    | null
  >(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    if (!openStudentMenuId) return
    function handleOutsideClick(e: MouseEvent) {
      if (studentMenuRef.current && !studentMenuRef.current.contains(e.target as Node)) {
        setOpenStudentMenuId(null)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenStudentMenuId(null)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [openStudentMenuId])

  useEffect(() => {
    if (!isStudentDropdownOpen) return
    function handleOutsideClick(e: MouseEvent) {
      if (
        studentDropdownRef.current &&
        !studentDropdownRef.current.contains(e.target as Node)
      ) {
        setIsStudentDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [isStudentDropdownOpen])

  function formatStudentLabel(s: StudentSummary): string {
    const full = [s.first_name, s.last_name].filter(Boolean).join(' ').trim()
    return full || s.email || 'Elev'
  }

  function handleToggleAssignToAll(checked: boolean) {
    setAssignToAll(checked)
    if (checked) {
      setSelectedStudentIds([])
      setIsStudentDropdownOpen(false)
    } else {
      setIsStudentDropdownOpen(true)
    }
  }

  function toggleStudentId(id: string) {
    if (assignToAll) {
      setAssignToAll(false)
      setSelectedStudentIds([id])
      return
    }
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const filteredStudents = students.filter((s) => {
    const q = studentSearch.trim().toLowerCase()
    if (!q) return true
    const fullName = formatStudentLabel(s).toLowerCase()
    const email = (s.email ?? '').toLowerCase()
    return fullName.includes(q) || email.includes(q)
  })

  function toggleAssignmentProgress(assignmentId: string) {
    setExpandedAssignmentIds((prev) =>
      prev.includes(assignmentId)
        ? prev.filter((id) => id !== assignmentId)
        : [...prev, assignmentId]
    )
  }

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
    if (!assignToAll && selectedStudentIds.length === 0) {
      setError('Selectează cel puțin un elev din dropdown sau bifează „Toți elevii din clasă”.')
      return
    }

    setIsSavingAssignment(true)
    const res = await createAssignmentAction(classroomId, {
      title: assignTitle.trim(),
      description: assignDesc.trim(),
      due_date: assignDue ? new Date(assignDue).toISOString() : null,
      problem_ids: selectedProblemIds,
      assign_to_all: assignToAll,
      student_ids: assignToAll ? [] : selectedStudentIds,
    })
    setIsSavingAssignment(false)

    if (!res.ok) {
      setError(res.error)
      return
    }

    setAssignments(res.assignments)
    setAssignTitle('')
    setAssignDesc('')
    setAssignDue('')
    setAssignToAll(true)
    setSelectedStudentIds([])
    setStudentSearch('')
    setIsStudentDropdownOpen(false)
    setSelectedProblemIds([])
    setShowCreateAssignment(false)
    showSuccessToast('Tema a fost creată.')
    router.refresh()
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return
    setIsDeleting(true)
    setError(null)

    if (pendingDelete.type === 'problem') {
      const res = await deleteProblemAction(classroomId, pendingDelete.id)
      setIsDeleting(false)
      setPendingDelete(null)
      if (!res.ok) {
        setError(res.error)
        return
      }
      showSuccessToast('Problema a fost ștearsă.')
      router.refresh()
      return
    }

    if (pendingDelete.type === 'assignment') {
      const assignmentId = pendingDelete.id
      const res = await deleteAssignmentAction(classroomId, assignmentId)
      setIsDeleting(false)
      setPendingDelete(null)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId))
      showSuccessToast('Tema a fost ștearsă.')
      router.refresh()
      return
    }

    if (pendingDelete.type === 'student') {
      const studentId = pendingDelete.id
      const res = await removeStudentAction(classroomId, studentId)
      setIsDeleting(false)
      setPendingDelete(null)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setStudents((prev) => prev.filter((s) => s.id !== studentId))
      setSelectedStudentIds((prev) => prev.filter((id) => id !== studentId))
      showSuccessToast('Elevul a fost exclus din clasă.')
      router.refresh()
      return
    }

    const materialId = pendingDelete.id
    const res = await deleteMaterialAction(classroomId, materialId)
    setIsDeleting(false)
    setPendingDelete(null)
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

  async function handleMaterialFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) {
      setMatFile(null)
      return
    }

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    if (!matTitle.trim()) {
      setMatTitle(file.name.replace(/\.(txt|md|pdf)$/i, ''))
    }

    if (isPdf) {
      setMatFile(file)
      setMatContent('')
      return
    }

    setMatFile(null)
    const text = await file.text()
    setMatContent(text)
  }

  function clearSelectedMaterialFile() {
    setMatFile(null)
    if (materialFileInputRef.current) {
      materialFileInputRef.current.value = ''
    }
  }

  async function handleCreateMaterial(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!matTitle.trim() || (!matFile && !matContent.trim())) {
      setError('Completează titlul și conținutul materialului sau încarcă un fișier (.txt, .md, .pdf).')
      return
    }

    setIsSavingMaterial(true)
    let res
    if (matFile) {
      const formData = new FormData()
      formData.append('title', matTitle.trim())
      formData.append('file', matFile)
      res = await createMaterialAction(classroomId, formData)
    } else {
      res = await createMaterialAction(classroomId, {
        title: matTitle.trim(),
        content_text: matContent.trim(),
      })
    }
    setIsSavingMaterial(false)

    if (!res.ok) {
      setError(res.error)
      return
    }

    setMaterials((prev) => [res.material, ...prev])
    setMatTitle('')
    setMatContent('')
    clearSelectedMaterialFile()

    if (res.indexing.queued) {
      showSuccessToast(
        'Material salvat! Extragerea fragmentelor și indexarea vectorială RAG rulează în fundal.'
      )
    } else {
      showSuccessToast(
        `Material adăugat (${res.indexing.chunks_created} fragmente${
          res.indexing.chunks_embedded > 0 ? ', indexat vectorial RAG' : ''
        }).`
      )
    }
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

                {/* Destinatari (Toți elevii sau elevi selectați explicit din dropdown) */}
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-zinc-900">Destinatari (Elevi)</p>
                      <p className="text-[11px] text-zinc-500">
                        Asignează tema întregii clase sau alege explicit anumiți elevi.
                      </p>
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50">
                      <input
                        type="checkbox"
                        checked={assignToAll}
                        onChange={(e) => handleToggleAssignToAll(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-zinc-300 accent-black"
                      />
                      <span>Toți elevii din clasă ({students.length})</span>
                    </label>
                  </div>

                  <div ref={studentDropdownRef} className="relative mt-3">
                    <button
                      type="button"
                      onClick={() => setIsStudentDropdownOpen((prev) => !prev)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-left text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-400"
                    >
                      <span className="truncate">
                        {assignToAll
                          ? `Toți elevii din clasă (${students.length}) — click pentru a alege elevi specifici`
                          : selectedStudentIds.length === 0
                            ? 'Selectează elevii din listă...'
                            : `${selectedStudentIds.length} ${
                                selectedStudentIds.length === 1 ? 'elev selectat' : 'elevi selectați'
                              }`}
                      </span>
                      <svg
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${
                          isStudentDropdownOpen ? 'rotate-180' : ''
                        }`}
                      >
                        <path
                          fillRule="evenodd"
                          d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </button>

                    {isStudentDropdownOpen && (
                      <div className="absolute left-0 right-0 z-20 mt-1.5 rounded-xl border border-zinc-200 bg-white p-2 shadow-lg">
                        {students.length > 4 && (
                          <input
                            type="text"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder="Caută elev după nume sau email..."
                            className="mb-2 w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs focus:border-zinc-400 focus:outline-none"
                          />
                        )}

                        {students.length === 0 ? (
                          <p className="px-2 py-3 text-center text-xs text-zinc-400">
                            Nu există elevi înscriși în această clasă încă.
                          </p>
                        ) : filteredStudents.length === 0 ? (
                          <p className="px-2 py-3 text-center text-xs text-zinc-400">
                            Niciun elev nu corespunde căutării.
                          </p>
                        ) : (
                          <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                            {filteredStudents.map((s) => {
                              const isChecked = !assignToAll && selectedStudentIds.includes(s.id)
                              return (
                                <label
                                  key={s.id}
                                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                                    isChecked
                                      ? 'bg-zinc-900 text-white'
                                      : 'text-zinc-800 hover:bg-zinc-100'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => toggleStudentId(s.id)}
                                      className="h-3.5 w-3.5 shrink-0 accent-black"
                                    />
                                    <span className="truncate font-medium">
                                      {formatStudentLabel(s)}
                                    </span>
                                  </span>
                                  {s.email && (
                                    <span
                                      className={`truncate text-[11px] ${
                                        isChecked ? 'text-zinc-300' : 'text-zinc-400'
                                      }`}
                                    >
                                      {s.email}
                                    </span>
                                  )}
                                </label>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!assignToAll && selectedStudentIds.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {selectedStudentIds.map((sid) => {
                        const student = students.find((item) => item.id === sid)
                        if (!student) return null
                        return (
                          <span
                            key={sid}
                            className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white"
                          >
                            <span>{formatStudentLabel(student)}</span>
                            <button
                              type="button"
                              onClick={() => toggleStudentId(sid)}
                              className="text-zinc-300 hover:text-white"
                              aria-label={`Elimină ${formatStudentLabel(student)}`}
                            >
                              ✕
                            </button>
                          </span>
                        )
                      })}
                    </div>
                  )}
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
                          {isTeacher && (
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                a.assign_to_all
                                  ? 'bg-zinc-100 text-zinc-700'
                                  : 'bg-indigo-100 text-indigo-800'
                              }`}
                              title={
                                a.assign_to_all
                                  ? 'Asignată tuturor elevilor din clasă'
                                  : a.assigned_students
                                      .map((s) => formatStudentLabel(s))
                                      .join(', ')
                              }
                            >
                              {a.assign_to_all
                                ? 'Toți elevii'
                                : `Elevi selectați (${a.assigned_students.length})`}
                            </span>
                          )}
                        </div>
                        {isTeacher && !a.assign_to_all && a.assigned_students.length > 0 && (
                          <p className="mt-1 text-[11px] text-indigo-700">
                            Asignată către:{' '}
                            {a.assigned_students.map((s) => formatStudentLabel(s)).join(', ')}
                          </p>
                        )}
                        {a.description && (
                          <p className="mt-1 text-xs text-zinc-600">{a.description}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs">
                        {isTeacher ? (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleAssignmentProgress(a.id)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition-colors ${
                                expandedAssignmentIds.includes(a.id)
                                  ? 'border-zinc-900 bg-zinc-900 text-white'
                                  : 'border-zinc-200 bg-zinc-100 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-200/70'
                              }`}
                            >
                              <span>
                                {a.completed_students_count}/{a.students_count} elevi au finalizat
                              </span>
                              <span className="text-[10px]">
                                {expandedAssignmentIds.includes(a.id) ? '▲' : '▼'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({ type: 'assignment', id: a.id, name: a.title })
                              }
                              className="text-rose-600 hover:underline"
                            >
                              Șterge
                            </button>
                          </>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            {a.total_problems > 0 && a.viewer_solved_count >= a.total_problems && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  a.viewer_submitted_late
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {a.viewer_submitted_late
                                  ? 'Predată cu întârziere'
                                  : a.due_date
                                    ? 'Predată la timp'
                                    : 'Finalizată'}
                              </span>
                            )}
                            <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-700">
                              {a.viewer_solved_count}/{a.total_problems} rezolvate
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {a.problems.map((p) => (
                        <Link
                          key={p.id}
                          href={`/dashboard/problems/${p.id}`}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                            p.solved && p.solved_late
                              ? 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              : p.solved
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
                          {p.solved && (
                            <span
                              className={`font-bold ${
                                p.solved_late ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {p.solved_late ? '✓ întârziere' : '✓'}
                            </span>
                          )}
                        </Link>
                      ))}
                    </div>

                    {/* Progres individual per elev (Profesor) */}
                    {isTeacher && expandedAssignmentIds.includes(a.id) && (
                      <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-zinc-900">
                            Status individual elevi ({a.students_progress?.length ?? 0})
                          </p>
                          <span className="text-[11px] text-zinc-500">
                            {a.completed_students_count} finalizate
                            {(a.late_completed_students_count ?? 0) > 0 && (
                              <span className="font-semibold text-amber-700">
                                {' '}
                                ({a.late_completed_students_count} cu întârziere)
                              </span>
                            )}{' '}
                            • {Math.max(0, a.students_count - a.completed_students_count)} în așteptare
                          </span>
                        </div>

                        {!a.students_progress || a.students_progress.length === 0 ? (
                          <p className="text-xs text-zinc-400">
                            Nu există elevi asignați pentru această temă.
                          </p>
                        ) : (
                          <ul className="divide-y divide-zinc-200/70 rounded-lg border border-zinc-200 bg-white">
                            {a.students_progress.map((st) => {
                              const isCompletedLate = st.completed && Boolean(st.submitted_late)
                              return (
                                <li
                                  key={st.id}
                                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <span
                                      className={`h-2 w-2 shrink-0 rounded-full ${
                                        isCompletedLate
                                          ? 'bg-amber-500'
                                          : st.completed
                                            ? 'bg-emerald-500'
                                            : st.solved_count > 0
                                              ? 'bg-amber-400'
                                              : 'bg-zinc-300'
                                      }`}
                                    />
                                    <div className="min-w-0">
                                      <p className="truncate font-semibold text-zinc-900">
                                        {formatStudentLabel(st)}
                                      </p>
                                      {st.email && (
                                        <p className="truncate text-[11px] text-zinc-400">
                                          {st.email}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {a.problems.map((p) => {
                                      const solved = st.solved_problem_ids.includes(p.id)
                                      const solvedLate = (st.late_problem_ids ?? []).includes(p.id)
                                      return (
                                        <span
                                          key={p.id}
                                          title={`${p.name}: ${
                                            solved
                                              ? solvedLate
                                                ? 'Rezolvată după termen'
                                                : 'Rezolvată la timp'
                                              : 'Nerezolvată'
                                          }`}
                                          className={`max-w-[140px] truncate rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                                            solved && solvedLate
                                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                                              : solved
                                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                                : 'border-zinc-200 bg-zinc-50 text-zinc-400'
                                          }`}
                                        >
                                          {solved ? '✓ ' : '○ '}
                                          {p.name}
                                        </span>
                                      )
                                    })}

                                    <span
                                      className={`ml-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                        isCompletedLate
                                          ? 'bg-amber-100 text-amber-800'
                                          : st.completed
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : st.solved_count > 0
                                              ? 'bg-amber-100 text-amber-800'
                                              : 'bg-zinc-100 text-zinc-600'
                                      }`}
                                    >
                                      {isCompletedLate
                                        ? `Finalizată cu întârziere (${st.solved_count}/${st.total_problems})`
                                        : st.completed
                                          ? a.due_date
                                            ? `Finalizată la timp (${st.solved_count}/${st.total_problems})`
                                            : `Finalizată (${st.solved_count}/${st.total_problems})`
                                          : st.solved_count > 0
                                            ? st.submitted_late
                                              ? `În lucru • întârziere (${st.solved_count}/${st.total_problems})`
                                              : `În lucru (${st.solved_count}/${st.total_problems})`
                                            : `Neîncepută (0/${st.total_problems})`}
                                    </span>
                                  </div>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    )}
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
                            onClick={() =>
                              setPendingDelete({
                                type: 'problem',
                                id: problem.id,
                                name: problem.name,
                              })
                            }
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
                  Poți scrie direct lecția în format text/Markdown sau poți încărca un fișier `.txt`,
                  `.md` sau `.pdf`. Materialul este împărțit automat în fragmente și indexat vectorial
                  (asincron pentru PDF-uri și texte lungi).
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
                    Încarcă fișier (.txt / .md / .pdf, max 10 MB) — opțional
                  </label>
                  <input
                    ref={materialFileInputRef}
                    type="file"
                    accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf"
                    onChange={(e) => void handleMaterialFileChange(e)}
                    className="mt-1 block w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-700"
                  />
                  {matFile && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] text-indigo-800">
                      <span className="truncate font-medium">
                        PDF selectat: {matFile.name} ({Math.max(1, Math.round(matFile.size / 1024))} KB)
                      </span>
                      <button
                        type="button"
                        onClick={clearSelectedMaterialFile}
                        className="shrink-0 font-semibold text-indigo-700 hover:underline"
                      >
                        Renunță
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Conținut lecție (Text / Markdown) {matFile ? '(opțional — textul va fi extras din PDF)' : '*'}
                </label>
                <textarea
                  rows={5}
                  required={!matFile}
                  disabled={Boolean(matFile)}
                  value={matContent}
                  onChange={(e) => setMatContent(e.target.value)}
                  placeholder={
                    matFile
                      ? 'Textul va fi extras automat din fișierul PDF la salvare...'
                      : 'Scrie explicațiile teoretice, reguli, exemple și capcane frecvente...'
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs disabled:bg-zinc-100 disabled:text-zinc-500"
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
                        onClick={() =>
                          setPendingDelete({ type: 'material', id: m.id, name: m.title })
                        }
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
                {students.map((st) => {
                  const fullName = formatStudentLabel(st)
                  const isMenuOpen = openStudentMenuId === st.id
                  return (
                    <li
                      key={st.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <span className="font-medium text-zinc-900">{fullName}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-zinc-500">{st.email}</span>
                        <div
                          className="relative"
                          ref={isMenuOpen ? studentMenuRef : null}
                        >
                          <button
                            type="button"
                            aria-label={`Acțiuni pentru ${fullName}`}
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            onClick={() =>
                              setOpenStudentMenuId((prev) => (prev === st.id ? null : st.id))
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            <svg
                              viewBox="0 0 20 20"
                              fill="currentColor"
                              className="h-4 w-4"
                              aria-hidden="true"
                            >
                              <path d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm0 5.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm0 5.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z" />
                            </svg>
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              className="absolute right-0 top-8 z-30 w-44 rounded-lg border border-zinc-200 bg-white py-1 shadow-lg"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenStudentMenuId(null)
                                  setPendingDelete({
                                    type: 'student',
                                    id: st.id,
                                    name: fullName,
                                  })
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50"
                              >
                                <svg
                                  viewBox="0 0 20 20"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth={1.75}
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M13 7a4 4 0 11-8 0 4 4 0 018 0zM3 17a6 6 0 0110-4.47M14 13l4 4m0-4l-4 4"
                                  />
                                </svg>
                                Exclude din clasă
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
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

      {/* Modală integrată de confirmare ștergere / excludere */}
      <ConfirmModal
        open={pendingDelete !== null}
        title={
          pendingDelete?.type === 'problem'
            ? `Ștergi problema „${pendingDelete.name}”?`
            : pendingDelete?.type === 'assignment'
              ? `Ștergi tema „${pendingDelete.name}”?`
              : pendingDelete?.type === 'material'
                ? `Ștergi materialul „${pendingDelete.name}”?`
                : pendingDelete?.type === 'student'
                  ? `Excluzi elevul „${pendingDelete.name}” din clasă?`
                  : 'Confirmă ștergerea'
        }
        description={
          pendingDelete?.type === 'problem'
            ? 'Această acțiune este ireversibilă. Problema, cazurile de test și toate submisiile asociate vor fi șterse definitiv.'
            : pendingDelete?.type === 'assignment'
              ? 'Tema va fi ștearsă din clasă. Problemele din catalog sau din clasă nu vor fi șterse.'
              : pendingDelete?.type === 'student'
                ? 'Elevul va fi eliminat din această clasă și nu va mai avea acces la temele, problemele și materialele ei. Contul și progresul general al elevului rămân intacte.'
                : 'Materialul și fragmentele lui indexate pentru Tutorul AI vor fi șterse definitiv.'
        }
        confirmLabel={pendingDelete?.type === 'student' ? 'Exclude elevul' : 'Șterge definitiv'}
        cancelLabel="Anulează"
        isLoading={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
