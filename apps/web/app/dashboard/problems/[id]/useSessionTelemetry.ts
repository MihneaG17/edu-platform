'use client'

import { useCallback, useRef } from 'react'
import type { EvaluationResult } from './actions'

const PAUSE_THRESHOLD_MS = 15_000
const LARGE_PASTE_CHARS = 80
const MAX_EVENTS = 50

export type PauseEvent = {
  at_sec: number
  duration_sec: number
}

export type ErrorTimelineEvent = {
  at_sec: number
  type: string
  summary?: string
  passed?: number
  total?: number
}

export type ErrorCounts = {
  compilation_error: number
  wrong_answer: number
  runtime_error: number
  time_limit_exceeded: number
}

export type SessionTelemetryPayload = {
  session_started_at: string
  session_duration_sec: number
  active_typing_sec: number
  pause_events: PauseEvent[]
  max_pause_sec: number
  total_pause_sec: number
  run_attempts: number
  submit_attempts: number
  error_counts: ErrorCounts
  error_timeline: ErrorTimelineEvent[]
  paste_events_count: number
  tutor_session_id: string | null
  tutor_messages_count: number
  max_hint_level_used: number
  code_length: number
}

export function useSessionTelemetry(initial: {
  tutorSessionId: string | null
  tutorMessagesCount: number
  maxHintLevelUsed: number
}) {
  const sessionStartedMs = useRef<number>(Date.now())
  const sessionStartedIso = useRef<string>(new Date(sessionStartedMs.current).toISOString())
  const lastActivityMs = useRef<number>(sessionStartedMs.current)
  const hasTypedRef = useRef<boolean>(false)

  const activeTypingMs = useRef<number>(0)
  const totalPauseMs = useRef<number>(0)
  const maxPauseMs = useRef<number>(0)
  const pauseEvents = useRef<PauseEvent[]>([])

  const runAttempts = useRef<number>(0)
  const submitAttempts = useRef<number>(0)
  const pasteEventsCount = useRef<number>(0)

  const errorCounts = useRef<ErrorCounts>({
    compilation_error: 0,
    wrong_answer: 0,
    runtime_error: 0,
    time_limit_exceeded: 0,
  })
  const errorTimeline = useRef<ErrorTimelineEvent[]>([])

  const tutorSessionId = useRef<string | null>(initial.tutorSessionId)
  const tutorMessagesCount = useRef<number>(initial.tutorMessagesCount)
  const maxHintLevelUsed = useRef<number>(initial.maxHintLevelUsed)

  const recordEditorChange = useCallback(
    (insertedChars: number, isProgrammatic = false) => {
      const now = Date.now()
      const gapMs = Math.max(0, now - lastActivityMs.current)

      if (hasTypedRef.current) {
        if (gapMs > PAUSE_THRESHOLD_MS) {
          totalPauseMs.current += gapMs
          if (gapMs > maxPauseMs.current) {
            maxPauseMs.current = gapMs
          }

          if (pauseEvents.current.length < MAX_EVENTS) {
            pauseEvents.current.push({
              at_sec: Math.round((lastActivityMs.current - sessionStartedMs.current) / 1000),
              duration_sec: Math.round(gapMs / 1000),
            })
          }
        } else {
          activeTypingMs.current += gapMs
        }
      } else {
        // First typing event: if student spent > 15s reading/thinking, record initial pause
        if (gapMs > PAUSE_THRESHOLD_MS) {
          totalPauseMs.current += gapMs
          if (gapMs > maxPauseMs.current) {
            maxPauseMs.current = gapMs
          }
          pauseEvents.current.push({
            at_sec: 0,
            duration_sec: Math.round(gapMs / 1000),
          })
        }
        hasTypedRef.current = true
      }

      if (!isProgrammatic && insertedChars > LARGE_PASTE_CHARS) {
        pasteEventsCount.current += 1
      }

      lastActivityMs.current = now
    },
    []
  )

  const recordRunAttempt = useCallback(() => {
    runAttempts.current += 1
  }, [])

  const recordTutorInteraction = useCallback((sessionId: string, hintLevel: 1 | 2 | 3) => {
    tutorSessionId.current = sessionId
    tutorMessagesCount.current += 1
    if (hintLevel > maxHintLevelUsed.current) {
      maxHintLevelUsed.current = hintLevel
    }
  }, [])

  const buildSubmissionTelemetry = useCallback((codeLength: number): SessionTelemetryPayload => {
    const now = Date.now()
    const trailingGapMs = Math.max(0, now - lastActivityMs.current)

    let effectiveTotalPauseMs = totalPauseMs.current
    let effectiveMaxPauseMs = maxPauseMs.current
    const effectivePauses = [...pauseEvents.current]

    if (trailingGapMs > PAUSE_THRESHOLD_MS) {
      effectiveTotalPauseMs += trailingGapMs
      if (trailingGapMs > effectiveMaxPauseMs) {
        effectiveMaxPauseMs = trailingGapMs
      }
      if (effectivePauses.length < MAX_EVENTS) {
        effectivePauses.push({
          at_sec: Math.round((lastActivityMs.current - sessionStartedMs.current) / 1000),
          duration_sec: Math.round(trailingGapMs / 1000),
        })
      }
    }

    submitAttempts.current += 1

    return {
      session_started_at: sessionStartedIso.current,
      session_duration_sec: Math.max(0, Math.round((now - sessionStartedMs.current) / 1000)),
      active_typing_sec: Math.round(activeTypingMs.current / 1000),
      pause_events: effectivePauses,
      max_pause_sec: Math.round(effectiveMaxPauseMs / 1000),
      total_pause_sec: Math.round(effectiveTotalPauseMs / 1000),
      run_attempts: runAttempts.current,
      submit_attempts: submitAttempts.current,
      error_counts: { ...errorCounts.current },
      error_timeline: [...errorTimeline.current],
      paste_events_count: pasteEventsCount.current,
      tutor_session_id: tutorSessionId.current,
      tutor_messages_count: tutorMessagesCount.current,
      max_hint_level_used: maxHintLevelUsed.current,
      code_length: codeLength,
    }
  }, [])

  const recordEvaluationOutcome = useCallback((evaluation: EvaluationResult) => {
    const now = Date.now()
    const atSec = Math.max(0, Math.round((now - sessionStartedMs.current) / 1000))

    if (
      evaluation.status === 'compilation_error' ||
      evaluation.status === 'wrong_answer' ||
      evaluation.status === 'runtime_error' ||
      evaluation.status === 'time_limit_exceeded'
    ) {
      errorCounts.current[evaluation.status] += 1
    }

    if (errorTimeline.current.length < MAX_EVENTS) {
      if (evaluation.status === 'compilation_error') {
        const firstLine = (evaluation.compiler_output ?? '')
          .split('\n')
          .map((l) => l.trim())
          .find((l) => l !== '')

        errorTimeline.current.push({
          at_sec: atSec,
          type: 'compilation_error',
          summary: firstLine ? firstLine.slice(0, 160) : 'Compilation error',
        })
      } else {
        const passed = evaluation.results.filter((r) => r.status === 'passed').length
        errorTimeline.current.push({
          at_sec: atSec,
          type: evaluation.status,
          passed,
          total: evaluation.results.length,
        })
      }
    }

    lastActivityMs.current = now
  }, [])

  return {
    recordEditorChange,
    recordRunAttempt,
    recordTutorInteraction,
    buildSubmissionTelemetry,
    recordEvaluationOutcome,
  }
}
