'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import MonacoCodeEditor from './MonacoCodeEditor'
import {
  runQuickCode,
  submitSolution,
  type CustomRunResult,
  type EvaluationResult,
  type GamificationResult,
  type SubmissionRecord,
} from './actions'
import type { SessionTelemetryPayload } from './useSessionTelemetry'

export type CodingLanguage = 'cpp' | 'python'

export const STARTER_CODE: Record<CodingLanguage, string> = {
  cpp: `#include <iostream>
using namespace std;

int main() {
    
    return 0;
}
`,
  python: `def main():
    pass


if __name__ == "__main__":
    main()
`,
}

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  accepted: {
    label: 'Accepted',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  ok: {
    label: 'Executat OK',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  passed: {
    label: 'Trecut',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  wrong_answer: {
    label: 'Wrong Answer',
    className: 'bg-red-100 text-red-800 border-red-200',
  },
  compilation_error: {
    label: 'Compilation Error',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  time_limit_exceeded: {
    label: 'Time Limit Exceeded',
    className: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  runtime_error: {
    label: 'Runtime Error',
    className: 'bg-rose-100 text-rose-800 border-rose-200',
  },
}

function getStatusMeta(status: string) {
  return (
    STATUS_LABELS[status] ?? {
      label: status,
      className: 'bg-zinc-100 text-zinc-800 border-zinc-200',
    }
  )
}

export default function CodeWorkspace({
  problemId,
  initialSubmissions,
  isTeacher,
  language,
  onLanguageChange,
  code,
  onCodeChange,
  onLoadSubmission,
  onEditorContentChange,
  buildSubmissionTelemetry,
  onEvaluationComplete,
  onQuickRunComplete,
}: {
  problemId: string
  initialSubmissions: SubmissionRecord[]
  isTeacher: boolean
  language: CodingLanguage
  onLanguageChange: (lang: CodingLanguage) => void
  code: string
  onCodeChange: (nextCode: string) => void
  onLoadSubmission: (sourceCode: string, codingLanguage: string) => void
  onEditorContentChange: (insertedChars: number, isProgrammatic?: boolean) => void
  buildSubmissionTelemetry: (codeLength: number) => SessionTelemetryPayload
  onEvaluationComplete: (evaluation: EvaluationResult) => void
  onQuickRunComplete: (payload: {
    evaluation?: EvaluationResult
    customResult?: CustomRunResult
  }) => void
}) {
  const router = useRouter()
  const [isRunning, setIsRunning] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null)
  const [evaluationLabel, setEvaluationLabel] = useState<string>('Rezultat evaluare')
  const [customResult, setCustomResult] = useState<CustomRunResult | null>(null)
  const [gamification, setGamification] = useState<GamificationResult | null>(null)
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>(initialSubmissions)

  const [showCustomInput, setShowCustomInput] = useState(false)
  const [customInput, setCustomInput] = useState('')
  const [loadedSubId, setLoadedSubId] = useState<string | null>(null)
  const resultsRef = useRef<HTMLDivElement | null>(null)

  const isBusy = isRunning || isSubmitting

  function scrollToResults() {
    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function handleResetCode() {
    onEditorContentChange(0, true)
    onCodeChange(STARTER_CODE[language])
  }

  async function handleQuickRun() {
    setIsRunning(true)
    setError(null)
    setGamification(null)

    const result = await runQuickCode(problemId, {
      source_code: code,
      coding_language: language,
      custom_input: showCustomInput ? customInput : null,
    })

    setIsRunning(false)

    if (!result.ok) {
      setError(result.error)
      scrollToResults()
      return
    }

    if (result.mode === 'custom') {
      setEvaluation(null)
      setCustomResult(result.custom_result)
      onQuickRunComplete({ customResult: result.custom_result })
      scrollToResults()
      return
    }

    setCustomResult(null)
    setEvaluation(result.evaluation)
    setEvaluationLabel('Test rapid (doar exemple publice)')
    onQuickRunComplete({ evaluation: result.evaluation })
    scrollToResults()
  }

  async function handleSubmit() {
    setIsSubmitting(true)
    setError(null)
    setCustomResult(null)
    setGamification(null)

    const telemetry = buildSubmissionTelemetry(code.length)

    const result = await submitSolution(problemId, {
      source_code: code,
      coding_language: language,
      telemetry,
    })

    setIsSubmitting(false)

    if (!result.ok) {
      setError(result.error)
      scrollToResults()
      return
    }

    setEvaluation(result.evaluation)
    setEvaluationLabel('Rezultat evaluare oficială (toate testele)')
    setSubmissions((prev) => [result.submission, ...prev])
    onEvaluationComplete(result.evaluation)

    if (result.gamification && result.gamification.xp_awarded > 0) {
      setGamification(result.gamification)
      router.refresh()
    }

    scrollToResults()
  }

  return (
    <div className="space-y-6">
      {/* Bara de control + Editor Monaco */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-zinc-800">Editor de cod</span>
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value as CodingLanguage)}
              disabled={isBusy}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700"
            >
              <option value="cpp">C++ 17 (GCC 14)</option>
              <option value="python">Python 3.12</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCustomInput((prev) => !prev)}
              disabled={isBusy}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                showCustomInput
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              Input custom
            </button>
            <button
              type="button"
              onClick={handleResetCode}
              disabled={isBusy}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
            >
              Resetează
            </button>
            <button
              type="button"
              onClick={handleQuickRun}
              disabled={isBusy}
              className="rounded-lg border border-zinc-900 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 disabled:opacity-50"
            >
              {isRunning ? 'Se rulează...' : 'Rulează (Test rapid)'}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isBusy}
              className="rounded-lg bg-black px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
            >
              {isSubmitting ? 'Se evaluează...' : 'Evaluează soluția'}
            </button>
          </div>
        </div>

        <div className="h-[420px] w-full bg-zinc-950">
          <MonacoCodeEditor
            value={code}
            language={language}
            onChange={onCodeChange}
            onContentChange={(insertedChars) => onEditorContentChange(insertedChars, false)}
          />
        </div>

        {/* Panou opțional input custom pentru Test rapid */}
        {showCustomInput && (
          <div className="border-t border-zinc-200 bg-zinc-50 px-4 py-3">
            <label
              htmlFor="custom_stdin"
              className="block text-xs font-semibold text-zinc-700"
            >
              Input custom (stdin) — folosit la „Rulează (Test rapid)”
            </label>
            <textarea
              id="custom_stdin"
              rows={3}
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Introdu datele de intrare pe care vrei să le testezi..."
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white p-2.5 font-mono text-xs text-zinc-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
            />
          </div>
        )}
      </div>

      {/* Ancoră scroll automat pentru rezultate evaluare */}
      <div ref={resultsRef} className="scroll-mt-20 space-y-6">
      {/* Banner XP & Streak */}
      {gamification && gamification.xp_awarded > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-900">
          <span className="font-semibold">
            Felicitări! Ai rezolvat problema pentru prima dată și ai primit +{gamification.xp_awarded} XP!
          </span>
          <span className="text-xs font-semibold text-emerald-800">
            Total: {gamification.total_xp} XP • Streak: {gamification.current_streak}{' '}
            {gamification.current_streak === 1 ? 'zi' : 'zile'}
          </span>
        </div>
      )}

      {/* Eroare de sistem / retea */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <strong>Eroare:</strong> {error}
        </div>
      )}

      {/* Rezultat rulare pe input custom */}
      {customResult && (
        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-semibold text-zinc-900">
                Rezultat rulare (Input custom)
              </h3>
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${getStatusMeta(customResult.status).className}`}
              >
                {getStatusMeta(customResult.status).label}
              </span>
            </div>
            <span className="text-xs text-zinc-500">
              Timp execuție: {customResult.execution_time_ms} ms
            </span>
          </div>

          {customResult.compiler_output ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold uppercase text-amber-800">Mesaj compilator</p>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-xs text-amber-950">
                {customResult.compiler_output}
              </pre>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-zinc-500">Output (stdout)</p>
                <pre className="mt-1 min-h-[56px] overflow-x-auto rounded-lg bg-zinc-50 p-3 font-mono text-xs text-zinc-900 ring-1 ring-zinc-200">
                  {customResult.stdout || '(gol)'}
                </pre>
              </div>
              <div>
                <p className="text-xs font-medium text-zinc-500">Erori (stderr)</p>
                <pre className="mt-1 min-h-[56px] overflow-x-auto rounded-lg bg-zinc-50 p-3 font-mono text-xs text-rose-800 ring-1 ring-zinc-200">
                  {customResult.stderr || '(fără erori)'}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Rezultatul ultimei evaluari (Submit sau Test rapid pe teste publice) */}
      {evaluation && (
        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-semibold text-zinc-900">{evaluationLabel}</h3>
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${getStatusMeta(evaluation.status).className}`}
              >
                {getStatusMeta(evaluation.status).label}
              </span>
            </div>

            <div className="flex items-center gap-4 text-sm">
              <span className="font-semibold text-zinc-900">
                Scor: {evaluation.score} / {evaluation.max_score}p
              </span>
              <span className="text-xs text-zinc-500">
                Timp max: {evaluation.execution_time_ms} ms
              </span>
            </div>
          </div>

          {evaluation.compiler_output && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold uppercase text-amber-800">
                Mesaj compilator
              </p>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-xs text-amber-950">
                {evaluation.compiler_output}
              </pre>
            </div>
          )}

          {evaluation.results.length > 0 && (
            <div className="space-y-3">
              {evaluation.results.map((tc) => {
                const meta = getStatusMeta(tc.status)
                return (
                  <div
                    key={tc.test_number}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-zinc-800">
                          Test #{tc.test_number} {tc.is_hidden ? '(Ascuns)' : '(Public)'}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <span className="text-zinc-500">
                        {tc.points_earned}/{tc.points_weight}p • {tc.execution_time_ms} ms
                      </span>
                    </div>

                    {!tc.is_hidden && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <div>
                          <p className="font-medium text-zinc-500">Input</p>
                          <pre className="mt-1 overflow-x-auto rounded bg-white p-2 font-mono ring-1 ring-zinc-200">
                            {tc.input_data}
                          </pre>
                        </div>
                        <div>
                          <p className="font-medium text-zinc-500">Output așteptat</p>
                          <pre className="mt-1 overflow-x-auto rounded bg-white p-2 font-mono ring-1 ring-zinc-200">
                            {tc.expected_output}
                          </pre>
                        </div>
                        <div>
                          <p className="font-medium text-zinc-500">Output produs</p>
                          <pre className="mt-1 overflow-x-auto rounded bg-white p-2 font-mono ring-1 ring-zinc-200">
                            {tc.actual_output || '(gol)'}
                          </pre>
                        </div>
                      </div>
                    )}

                    {tc.error_output && (
                      <pre className="mt-2 overflow-x-auto rounded bg-rose-50 p-2 font-mono text-rose-800">
                        {tc.error_output}
                      </pre>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
      </div>

      {/* Istoricul submisiilor cu incarcare in editor */}
      <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-zinc-900">
          {isTeacher ? 'Submisiile clasei' : 'Submisiile tale'} ({submissions.length})
        </h3>

        {submissions.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">
            Nu există submisii încă pentru această problemă.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  {isTeacher && <th className="pb-2 pr-4 font-medium">Elev</th>}
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 pr-4 font-medium">Scor</th>
                  <th className="pb-2 pr-4 font-medium">Limbaj</th>
                  <th className="pb-2 pr-4 font-medium">Timp</th>
                  <th className="pb-2 pr-4 font-medium">Data</th>
                  <th className="pb-2 text-right font-medium">Cod</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {submissions.map((sub) => {
                  const meta = getStatusMeta(sub.status)
                  const studentName = sub.student
                    ? [sub.student.first_name, sub.student.last_name].filter(Boolean).join(' ') ||
                      sub.student.email
                    : null

                  return (
                    <tr key={sub.id} className="hover:bg-zinc-50">
                      {isTeacher && (
                        <td className="py-2.5 pr-4 font-medium text-zinc-800">
                          {studentName || '—'}
                        </td>
                      )}
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-semibold text-zinc-900">{sub.score}p</td>
                      <td className="py-2.5 pr-4 uppercase text-zinc-600">
                        {sub.coding_language}
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-500">
                        {sub.execution_time_ms != null ? `${sub.execution_time_ms} ms` : '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-500">
                        {new Date(sub.created_at).toLocaleString('ro-RO')}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSubmission(sub.source_code, sub.coding_language)
                            setLoadedSubId(sub.id)
                          }}
                          className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-black"
                        >
                          {loadedSubId === sub.id ? 'Încărcat ✓' : 'Încarcă în editor'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
