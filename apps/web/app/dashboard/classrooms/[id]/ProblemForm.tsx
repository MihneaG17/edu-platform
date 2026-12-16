'use client'

import { type FormEvent, useState } from 'react'
import { saveProblemAction, type ProblemTestCaseInput } from './actions'

export type EditableProblem = {
  id: string
  name: string
  description: string
  difficulty: 'easy' | 'medium' | 'hard'
  time_limit_ms: number
  memory_limit_mb: number
  concept_tags: string[]
  test_cases?: Array<{
    id?: string
    input_data: string
    expected_output: string
    is_hidden: boolean
    points_weight: number
  }>
}

const DEFAULT_TESTS: ProblemTestCaseInput[] = [
  { input_data: '', expected_output: '', is_hidden: false, points_weight: 50 },
  { input_data: '', expected_output: '', is_hidden: true, points_weight: 50 },
]

export default function ProblemForm({
  classroomId,
  initialProblem,
  onSaved,
  onCancel,
}: {
  classroomId: string
  initialProblem?: EditableProblem | null
  onSaved: (message: string) => void
  onCancel?: () => void
}) {
  const isEditing = Boolean(initialProblem)

  const [name, setName] = useState(initialProblem?.name ?? '')
  const [description, setDescription] = useState(initialProblem?.description ?? '')
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>(
    initialProblem?.difficulty ?? 'easy'
  )
  const [timeLimitMs, setTimeLimitMs] = useState<number>(initialProblem?.time_limit_ms ?? 1000)
  const [memoryLimitMb, setMemoryLimitMb] = useState<number>(
    initialProblem?.memory_limit_mb ?? 64
  )
  const [tagsText, setTagsText] = useState((initialProblem?.concept_tags ?? []).join(', '))
  const [testCases, setTestCases] = useState<ProblemTestCaseInput[]>(
    initialProblem?.test_cases && initialProblem.test_cases.length > 0
      ? initialProblem.test_cases.map((tc) => ({
          input_data: tc.input_data,
          expected_output: tc.expected_output,
          is_hidden: tc.is_hidden,
          points_weight: tc.points_weight,
        }))
      : DEFAULT_TESTS
  )

  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const totalPoints = testCases.reduce((sum, tc) => sum + (Number(tc.points_weight) || 0), 0)

  function updateTestCase(index: number, patch: Partial<ProblemTestCaseInput>) {
    setTestCases((prev) => prev.map((tc, i) => (i === index ? { ...tc, ...patch } : tc)))
  }

  function addTestCase() {
    if (testCases.length >= 20) return
    setTestCases((prev) => [
      ...prev,
      { input_data: '', expected_output: '', is_hidden: true, points_weight: 20 },
    ])
  }

  function removeTestCase(index: number) {
    if (testCases.length <= 1) return
    setTestCases((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    const validTests = testCases.filter(
      (tc) => tc.input_data.trim() !== '' && tc.expected_output.trim() !== ''
    )
    if (validTests.length === 0) {
      setError('Completează cel puțin un caz de test cu input și output așteptat.')
      return
    }

    setIsSaving(true)
    const conceptTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)

    const result = await saveProblemAction(classroomId, initialProblem?.id ?? null, {
      name: name.trim(),
      description: description.trim(),
      difficulty,
      time_limit_ms: timeLimitMs,
      memory_limit_mb: memoryLimitMb,
      concept_tags: conceptTags,
      test_cases: validTests,
    })

    setIsSaving(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    if (!isEditing) {
      setName('')
      setDescription('')
      setTagsText('')
      setTestCases(DEFAULT_TESTS)
    }

    onSaved(isEditing ? 'Problema a fost actualizată.' : 'Problema a fost adăugată în clasă.')
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-zinc-700">Titlu problemă *</label>
          <input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Suma elementelor pare"
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700">Dificultate</label>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-700">Enunț *</label>
        <textarea
          rows={4}
          required
          minLength={5}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descrie datele de intrare, cerința și datele de ieșire..."
          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-medium text-zinc-700">
            Concepte (separate prin virgulă)
          </label>
          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="vectori, conditii_limita"
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-zinc-700">Limită timp (ms)</label>
          <input
            type="number"
            min={100}
            max={10000}
            value={timeLimitMs}
            onChange={(e) => setTimeLimitMs(Number(e.target.value) || 1000)}
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-zinc-700">Limită memorie (MB)</label>
          <input
            type="number"
            min={16}
            max={1024}
            value={memoryLimitMb}
            onChange={(e) => setMemoryLimitMb(Number(e.target.value) || 64)}
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          />
        </div>
      </div>

      {/* Lista dinamica de cazuri de test */}
      <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-zinc-800">
              Cazuri de test ({testCases.length}/20)
            </p>
            <p className="text-[11px] text-zinc-500">
              Punctaj total:{' '}
              <strong
                className={totalPoints === 100 ? 'text-emerald-700' : 'text-amber-700'}
              >
                {totalPoints}p
              </strong>
              {totalPoints !== 100 && ' (recomandat 100p)'}
            </p>
          </div>
          <button
            type="button"
            disabled={testCases.length >= 20}
            onClick={addTestCase}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
          >
            + Adaugă caz de test
          </button>
        </div>

        <div className="space-y-3">
          {testCases.map((tc, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-zinc-200 bg-white p-3.5 text-xs"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-zinc-800">Test #{idx + 1}</span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-600">
                    <input
                      type="checkbox"
                      checked={tc.is_hidden}
                      onChange={(e) => updateTestCase(idx, { is_hidden: e.target.checked })}
                      className="rounded border-zinc-300"
                    />
                    <span>{tc.is_hidden ? 'Ascuns' : 'Public'}</span>
                  </label>
                  <label className="inline-flex items-center gap-1 text-zinc-600">
                    <span>Puncte:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={tc.points_weight}
                      onChange={(e) =>
                        updateTestCase(idx, { points_weight: Number(e.target.value) || 1 })
                      }
                      className="w-16 rounded border border-zinc-300 px-2 py-0.5 text-xs text-zinc-900"
                    />
                  </label>
                  {testCases.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTestCase(idx)}
                      className="text-rose-600 hover:underline"
                    >
                      Șterge
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-zinc-500">Input *</label>
                  <textarea
                    rows={2}
                    required
                    value={tc.input_data}
                    onChange={(e) => updateTestCase(idx, { input_data: e.target.value })}
                    className="mt-1 w-full rounded border border-zinc-300 p-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-500">Output așteptat *</label>
                  <textarea
                    rows={2}
                    required
                    value={tc.expected_output}
                    onChange={(e) => updateTestCase(idx, { expected_output: e.target.value })}
                    className="mt-1 w-full rounded border border-zinc-300 p-2 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
          >
            Anulează
          </button>
        )}
        <button
          type="submit"
          disabled={isSaving}
          className="rounded-lg bg-black px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          {isSaving
            ? 'Se salvează...'
            : isEditing
              ? 'Salvează modificările'
              : 'Adaugă problemă'}
        </button>
      </div>
    </form>
  )
}
