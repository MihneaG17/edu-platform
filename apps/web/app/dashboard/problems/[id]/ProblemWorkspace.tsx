'use client'

import { useState } from 'react'
import CodeWorkspace, { STARTER_CODE, type CodingLanguage } from './CodeWorkspace'
import TutorChatPanel from './TutorChatPanel'
import { useSessionTelemetry } from './useSessionTelemetry'
import type {
  CustomRunResult,
  EvaluationResult,
  SubmissionRecord,
  TutorMessageRecord,
  TutorSessionRecord,
} from './actions'

function extractEvaluationError(evaluation: EvaluationResult): string | null {
  if (evaluation.status === 'accepted') {
    return null
  }

  if (evaluation.compiler_output && evaluation.compiler_output.trim() !== '') {
    return `Compilation Error:\n${evaluation.compiler_output.trim()}`
  }

  const firstFailedPublic = evaluation.results.find(
    (tc) => !tc.is_hidden && tc.status !== 'passed'
  )

  if (firstFailedPublic) {
    const parts = [
      `Status evaluare: ${evaluation.status} (${evaluation.score}/${evaluation.max_score}p)`,
      `Test #${firstFailedPublic.test_number} (Public): ${firstFailedPublic.status}`,
    ]

    if (firstFailedPublic.input_data !== undefined) {
      parts.push(`Input: ${firstFailedPublic.input_data}`)
    }
    if (firstFailedPublic.expected_output !== undefined) {
      parts.push(`Output așteptat: ${firstFailedPublic.expected_output}`)
    }
    if (firstFailedPublic.actual_output !== undefined) {
      parts.push(`Output produs: ${firstFailedPublic.actual_output || '(gol)'}`)
    }
    if (firstFailedPublic.error_output) {
      parts.push(`Stderr: ${firstFailedPublic.error_output}`)
    }

    return parts.join('\n')
  }

  return `Status evaluare: ${evaluation.status} (${evaluation.score}/${evaluation.max_score}p)`
}

function extractCustomRunError(result: CustomRunResult): string | null {
  if (result.status === 'ok') {
    return null
  }
  if (result.compiler_output) {
    return `Compilation Error:\n${result.compiler_output}`
  }
  if (result.stderr) {
    return `${result.status}:\n${result.stderr}`
  }
  return `Status rulare rapidă: ${result.status}`
}

export default function ProblemWorkspace({
  problemId,
  initialSubmissions,
  initialTutorSession,
  initialTutorMessages,
  isTeacher,
  defaultLanguage = 'cpp',
}: {
  problemId: string
  initialSubmissions: SubmissionRecord[]
  initialTutorSession: TutorSessionRecord | null
  initialTutorMessages: TutorMessageRecord[]
  isTeacher: boolean
  defaultLanguage?: CodingLanguage
}) {
  const [language, setLanguage] = useState<CodingLanguage>(defaultLanguage)
  const [codeByLanguage, setCodeByLanguage] = useState<Record<CodingLanguage, string>>({
    cpp: STARTER_CODE.cpp,
    python: STARTER_CODE.python,
  })
  const [lastEvaluationError, setLastEvaluationError] = useState<string | null>(null)

  const code = codeByLanguage[language]

  const initialMaxHintLevel = initialTutorMessages.reduce(
    (max, msg) => (msg.hint_level && msg.hint_level > max ? msg.hint_level : max),
    0
  )
  const initialTutorCount = initialTutorMessages.filter((m) => m.sender === 'tutor').length

  const telemetry = useSessionTelemetry({
    tutorSessionId: initialTutorSession?.id ?? null,
    tutorMessagesCount: initialTutorCount,
    maxHintLevelUsed: initialMaxHintLevel,
  })

  function handleCodeChange(nextCode: string) {
    setCodeByLanguage((prev) => ({
      ...prev,
      [language]: nextCode,
    }))
  }

  function handleLoadSubmission(sourceCode: string, codingLanguage: string) {
    const lang: CodingLanguage = codingLanguage === 'python' ? 'python' : 'cpp'
    setLanguage(lang)
    setCodeByLanguage((prev) => ({
      ...prev,
      [lang]: sourceCode,
    }))
    telemetry.recordEditorChange(0, true)
  }

  function handleEvaluationComplete(evaluation: EvaluationResult) {
    telemetry.recordEvaluationOutcome(evaluation)
    setLastEvaluationError(extractEvaluationError(evaluation))
  }

  function handleQuickRunComplete(payload: {
    evaluation?: EvaluationResult
    customResult?: CustomRunResult
  }) {
    telemetry.recordRunAttempt()
    if (payload.evaluation) {
      telemetry.recordEvaluationOutcome(payload.evaluation)
      setLastEvaluationError(extractEvaluationError(payload.evaluation))
    } else if (payload.customResult) {
      setLastEvaluationError(extractCustomRunError(payload.customResult))
    }
  }

  function handleTutorInteraction(session: TutorSessionRecord, hintLevel: 1 | 2 | 3) {
    telemetry.recordTutorInteraction(session.id, hintLevel)
  }

  return (
    <section className="grid items-start gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <CodeWorkspace
          problemId={problemId}
          initialSubmissions={initialSubmissions}
          isTeacher={isTeacher}
          language={language}
          onLanguageChange={setLanguage}
          code={code}
          onCodeChange={handleCodeChange}
          onLoadSubmission={handleLoadSubmission}
          onEditorContentChange={telemetry.recordEditorChange}
          buildSubmissionTelemetry={telemetry.buildSubmissionTelemetry}
          onEvaluationComplete={handleEvaluationComplete}
          onQuickRunComplete={handleQuickRunComplete}
        />
      </div>

      <div className="lg:col-span-1">
        <TutorChatPanel
          problemId={problemId}
          code={code}
          language={language}
          lastEvaluationError={lastEvaluationError}
          initialSession={initialTutorSession}
          initialMessages={initialTutorMessages}
          onTutorInteraction={handleTutorInteraction}
        />
      </div>
    </section>
  )
}
