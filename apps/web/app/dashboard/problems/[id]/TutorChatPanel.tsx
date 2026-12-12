'use client'

import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import {
  sendTutorMessage,
  submitTutorFeedback,
  type TutorMessageRecord,
  type TutorSessionRecord,
} from './actions'

const HINT_LEVELS: Array<{
  level: 1 | 2 | 3
  label: string
  shortDescription: string
}> = [
  {
    level: 1,
    label: 'Nivel 1',
    shortDescription: 'Orientare prin întrebări (fără cod)',
  },
  {
    level: 2,
    label: 'Nivel 2',
    shortDescription: 'Indiciu localizat + exemplu pas cu pas',
  },
  {
    level: 3,
    label: 'Nivel 3',
    shortDescription: 'Ghidaj structurat / pseudocod abstract',
  },
]

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g)

  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-zinc-200/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-900"
        >
          {token.slice(1, -1)}
        </code>
      )
    }

    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950">
          {token.slice(2, -2)}
        </strong>
      )
    }

    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={idx} className="italic">
          {token.slice(1, -1)}
        </em>
      )
    }

    return token
  })
}

function FormattedMessage({ content }: { content: string }) {
  const blocks = content.split(/(```[\s\S]*?```)/g)

  return (
    <div className="space-y-2 leading-relaxed">
      {blocks.map((block, blockIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_+-]*\n/, '')
          return (
            <pre
              key={blockIdx}
              className="overflow-x-auto rounded-lg bg-zinc-900 p-2.5 font-mono text-[11px] text-zinc-100"
            >
              {inner.trim()}
            </pre>
          )
        }

        const lines = block
          .split('\n')
          .map((line) => line.trimEnd())
          .filter((line) => line.trim() !== '')

        if (lines.length === 0) {
          return null
        }

        const elements: ReactNode[] = []
        let listItems: string[] = []

        const flushList = (keyPrefix: string) => {
          if (listItems.length === 0) return
          elements.push(
            <ul key={`${keyPrefix}-list`} className="list-disc space-y-1 pl-4">
              {listItems.map((item, i) => (
                <li key={i}>{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          )
          listItems = []
        }

        lines.forEach((line, lineIdx) => {
          const bulletMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.*)$/)
          if (bulletMatch) {
            listItems.push(bulletMatch[1] ?? '')
          } else {
            flushList(`${blockIdx}-${lineIdx}`)
            elements.push(<p key={`${blockIdx}-${lineIdx}`}>{renderInlineMarkdown(line)}</p>)
          }
        })

        flushList(`${blockIdx}-end`)

        return (
          <div key={blockIdx} className="space-y-1.5">
            {elements}
          </div>
        )
      })}
    </div>
  )
}

export default function TutorChatPanel({
  problemId,
  code,
  language,
  lastEvaluationError,
  initialSession,
  initialMessages,
  onTutorInteraction,
}: {
  problemId: string
  code: string
  language: 'cpp'
  lastEvaluationError: string | null
  initialSession: TutorSessionRecord | null
  initialMessages: TutorMessageRecord[]
  onTutorInteraction: (session: TutorSessionRecord, hintLevel: 1 | 2 | 3) => void
}) {
  const [session, setSession] = useState<TutorSessionRecord | null>(initialSession)
  const [messages, setMessages] = useState<TutorMessageRecord[]>(initialMessages)
  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1)
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingFeedbackId, setPendingFeedbackId] = useState<string | null>(null)

  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages.length, isSending])

  async function handleSend(customMessage?: string, overrideHintLevel?: 1 | 2 | 3) {
    const text = (customMessage ?? input).trim()
    if (!text || isSending) {
      return
    }

    const levelToUse = overrideHintLevel ?? hintLevel

    setError(null)
    setIsSending(true)
    if (!customMessage) {
      setInput('')
    }

    // Optimistic student message while waiting for the AI response
    const optimisticId = `temp-${Date.now()}`
    const optimisticMessage: TutorMessageRecord = {
      id: optimisticId,
      session_id: session?.id ?? 'pending',
      sender: 'student',
      content: text,
      hint_level: null,
      helpful: null,
      created_at: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, optimisticMessage])

    const result = await sendTutorMessage(problemId, {
      message: text,
      source_code: code,
      coding_language: language,
      last_evaluation_error: lastEvaluationError,
      requested_hint_level: levelToUse,
    })

    setIsSending(false)

    if (!result.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId))
      if (!customMessage) {
        setInput(text)
      }
      setError(result.error)
      return
    }

    setSession(result.session)
    onTutorInteraction(result.session, levelToUse)
    setMessages((prev) => [
      ...prev.filter((m) => m.id !== optimisticId),
      result.student_message,
      result.tutor_message,
    ])
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault()
    void handleSend()
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSend()
    }
  }

  async function handleFeedback(messageId: string, helpful: boolean) {
    if (pendingFeedbackId === messageId) return

    const previous = messages.find((m) => m.id === messageId)?.helpful ?? null
    setPendingFeedbackId(messageId)
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, helpful } : m))
    )

    const result = await submitTutorFeedback(messageId, helpful)
    setPendingFeedbackId(null)

    if (!result.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, helpful: previous } : m))
      )
      setError(result.error)
    }
  }

  const activeHintMeta = HINT_LEVELS.find((h) => h.level === hintLevel) ?? HINT_LEVELS[0]!

  return (
    <aside className="flex h-[680px] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm lg:sticky lg:top-6">
      {/* Header */}
      <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Tutor AI Socratic</h2>
            <p className="text-[11px] text-zinc-500">
              Indicii logice în timp real, fără soluții copiate
            </p>
          </div>
          {session && session.hints_given_count > 0 && (
            <span className="rounded-full bg-zinc-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700">
              {session.hints_given_count}{' '}
              {session.hints_given_count === 1 ? 'indiciu' : 'indicii'}
            </span>
          )}
        </div>

        {/* Indicator context live */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Vede codul curent
          </span>
          {lastEvaluationError && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800 ring-1 ring-amber-200">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Eroare detectată
            </span>
          )}
        </div>

        {/* Selector nivel indiciu 1 / 2 / 3 */}
        <div className="mt-3">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-zinc-200/70 p-0.5">
            {HINT_LEVELS.map((item) => {
              const active = hintLevel === item.level
              return (
                <button
                  key={item.level}
                  type="button"
                  onClick={() => setHintLevel(item.level)}
                  className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">{activeHintMeta.shortDescription}</p>
        </div>
      </div>

      {/* Istoric conversatie */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 p-4 text-xs leading-relaxed text-zinc-600">
            <p className="font-semibold text-zinc-800">Cum te pot ajuta?</p>
            <p className="mt-1">
              Întreabă-mă orice despre abordarea ta sau folosește butoanele rapide de mai jos.
              Văd automat codul tău din editor și ultima eroare de evaluare — fără să îți dau
              direct rezolvarea.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isStudent = msg.sender === 'student'
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isStudent ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs ${
                    isStudent
                      ? 'bg-zinc-900 text-white'
                      : 'border border-zinc-200 bg-zinc-50 text-zinc-800'
                  }`}
                >
                  {!isStudent && msg.hint_level && (
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="rounded bg-zinc-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-700">
                        Indiciu Nivel {msg.hint_level}
                      </span>
                    </div>
                  )}

                  {isStudent ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  ) : (
                    <FormattedMessage content={msg.content} />
                  )}

                  {!isStudent && (
                    <div className="mt-2 flex items-center justify-end gap-1 border-t border-zinc-200/80 pt-1.5">
                      <span className="mr-1 text-[10px] text-zinc-400">Util?</span>
                      <button
                        type="button"
                        aria-label="Răspuns util"
                        disabled={pendingFeedbackId === msg.id}
                        onClick={() => void handleFeedback(msg.id, true)}
                        className={`rounded px-1.5 py-0.5 text-xs transition-colors ${
                          msg.helpful === true
                            ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                            : 'text-zinc-500 hover:bg-zinc-200/70'
                        }`}
                      >
                        👍
                      </button>
                      <button
                        type="button"
                        aria-label="Răspuns neutil"
                        disabled={pendingFeedbackId === msg.id}
                        onClick={() => void handleFeedback(msg.id, false)}
                        className={`rounded px-1.5 py-0.5 text-xs transition-colors ${
                          msg.helpful === false
                            ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'
                            : 'text-zinc-500 hover:bg-zinc-200/70'
                        }`}
                      >
                        👎
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}

        {isSending && (
          <div className="flex items-start">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-400" />
                Tutorul analizează codul...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Eroare */}
      {error && (
        <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Actiuni rapide + formular trimitere */}
      <div className="border-t border-zinc-200 bg-zinc-50 p-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={isSending}
            onClick={() =>
              void handleSend(
                lastEvaluationError
                  ? 'Explică-mi de ce apare această eroare și unde ar trebui să mă uit.'
                  : 'Nu sunt sigur de ce nu merge codul meu. Poți să mă ajuți să găsesc eroarea?'
              )
            }
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
              lastEvaluationError
                ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200/80'
                : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            Explică-mi eroarea
          </button>
          <button
            type="button"
            disabled={isSending}
            onClick={() =>
              void handleSend('M-am blocat. Dă-mi un indiciu pentru următorul pas.')
            }
            className="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            Dă-mi un indiciu
          </button>
          <button
            type="button"
            disabled={isSending}
            onClick={() =>
              void handleSend('Verifică-mi logica din cod și spune-mi ce cazuri limită am omis.')
            }
            className="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            Verifică-mi logica
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending}
            placeholder="Întreabă Tutorul AI (Enter trimite)..."
            className="flex-1 resize-none rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 disabled:bg-zinc-100"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            className="rounded-lg bg-black px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            Trimite
          </button>
        </form>
      </div>
    </aside>
  )
}
