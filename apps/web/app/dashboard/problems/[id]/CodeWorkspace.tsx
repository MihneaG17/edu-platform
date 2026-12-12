'use client'

import { useRef, useState } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import {
  submitSolution,
  type EvaluationResult,
  type SubmissionRecord,
} from './actions'
import type { SessionTelemetryPayload } from './useSessionTelemetry'

export const STARTER_CODE: Record<string, string> = {
  cpp: `#include <iostream>
using namespace std;

int main() {
    
    return 0;
}
`,
}

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  accepted: {
    label: 'Accepted',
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
  onEditorContentChange,
  buildSubmissionTelemetry,
  onEvaluationComplete,
}: {
  problemId: string
  initialSubmissions: SubmissionRecord[]
  isTeacher: boolean
  language: 'cpp'
  onLanguageChange: (lang: 'cpp') => void
  code: string
  onCodeChange: (nextCode: string) => void
  onEditorContentChange: (insertedChars: number, isProgrammatic?: boolean) => void
  buildSubmissionTelemetry: (codeLength: number) => SessionTelemetryPayload
  onEvaluationComplete: (evaluation: EvaluationResult) => void
}) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null)
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>(initialSubmissions)
  const isResettingRef = useRef<boolean>(false)

  const handleEditorMount: OnMount = (editor) => {
    editor.onDidChangeModelContent((event) => {
      const insertedChars = event.changes.reduce((sum, change) => sum + change.text.length, 0)
      onEditorContentChange(insertedChars, isResettingRef.current)
      isResettingRef.current = false
    })
  }

  function handleResetCode() {
    isResettingRef.current = true
    onCodeChange(STARTER_CODE[language] ?? '')
  }

  async function handleSubmit() {
    setIsSubmitting(true)
    setError(null)

    const telemetry = buildSubmissionTelemetry(code.length)

    const result = await submitSolution(problemId, {
      source_code: code,
      coding_language: language,
      telemetry,
    })

    setIsSubmitting(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    setEvaluation(result.evaluation)
    setSubmissions((prev) => [result.submission, ...prev])
    onEvaluationComplete(result.evaluation)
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
              onChange={(e) => onLanguageChange(e.target.value as 'cpp')}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700"
            >
              <option value="cpp">C++ 17 (GCC 14)</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetCode}
              disabled={isSubmitting}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
            >
              Resetează
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="rounded-lg bg-black px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors"
            >
              {isSubmitting ? 'Se evaluează...' : 'Evaluează soluția'}
            </button>
          </div>
        </div>

        <div className="h-[420px] w-full">
          <Editor
            height="100%"
            language="cpp"
            theme="vs-dark"
            value={code}
            onMount={handleEditorMount}
            onChange={(value) => onCodeChange(value ?? '')}
            options={{
              fontSize: 14,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 4,
            }}
          />
        </div>
      </div>

      {/* Eroare de sistem / retea */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <strong>Eroare:</strong> {error}
        </div>
      )}

      {/* Rezultatul ultimei evaluari */}
      {evaluation && (
        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-semibold text-zinc-900">Rezultat evaluare</h3>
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

      {/* Istoricul submisiilor */}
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
                  <th className="pb-2 font-medium">Data</th>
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
                      <td className="py-2.5 text-zinc-500">
                        {new Date(sub.created_at).toLocaleString('ro-RO')}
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
