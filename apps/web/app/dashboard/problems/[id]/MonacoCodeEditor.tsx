'use client'

import { useEffect, useRef, useState } from 'react'
import type * as MonacoNamespace from 'monaco-editor'

type MonacoCodeEditorProps = {
  value: string
  language: string
  onChange: (nextValue: string) => void
  onContentChange?: (insertedChars: number) => void
}

type GlobalWithMonacoEnv = typeof globalThis & {
  MonacoEnvironment?: {
    getWorker?: (workerId: string, label: string) => Worker
  }
}

export default function MonacoCodeEditor({
  value,
  language,
  onChange,
  onContentChange,
}: MonacoCodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<MonacoNamespace.editor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<typeof MonacoNamespace | null>(null)
  const isApplyingExternalValueRef = useRef<boolean>(false)

  // Keep latest callbacks in refs so editor mount effect never tears down on re-render
  const onChangeRef = useRef(onChange)
  const onContentChangeRef = useRef(onContentChange)
  const initialValueRef = useRef(value)
  const initialLanguageRef = useRef(language)

  useEffect(() => {
    onChangeRef.current = onChange
    onContentChangeRef.current = onContentChange
  }, [onChange, onContentChange])

  const [isReady, setIsReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let disposed = false
    let contentListener: MonacoNamespace.IDisposable | null = null

    async function initMonaco() {
      try {
        const globalEnv = globalThis as GlobalWithMonacoEnv
        if (!globalEnv.MonacoEnvironment) {
          globalEnv.MonacoEnvironment = {
            getWorker() {
              return new Worker(
                new URL('monaco-editor/editor/editor.worker.js', import.meta.url),
                { type: 'module' }
              )
            },
          }
        }

        const monaco = await import('monaco-editor')
        if (disposed || !containerRef.current) {
          return
        }

        monacoRef.current = monaco

        const instance = monaco.editor.create(containerRef.current, {
          value: initialValueRef.current,
          language: initialLanguageRef.current,
          theme: 'vs-dark',
          fontSize: 14,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 4,
        })

        editorRef.current = instance

        contentListener = instance.onDidChangeModelContent((event) => {
          if (isApplyingExternalValueRef.current) {
            return
          }
          const insertedChars = event.changes.reduce(
            (sum, change) => sum + change.text.length,
            0
          )
          onContentChangeRef.current?.(insertedChars)
          onChangeRef.current(instance.getValue())
        })

        setIsReady(true)
      } catch (err: unknown) {
        if (!disposed) {
          setLoadError(
            err instanceof Error ? err.message : 'Eroare la inițializarea Monaco Editor.'
          )
        }
      }
    }

    void initMonaco()

    return () => {
      disposed = true
      contentListener?.dispose()
      if (editorRef.current) {
        const model = editorRef.current.getModel()
        editorRef.current.dispose()
        model?.dispose()
        editorRef.current = null
      }
    }
  }, [])

  // Sync external value updates ("Reseteaza")
  useEffect(() => {
    const instance = editorRef.current
    if (!instance) return

    if (value !== instance.getValue()) {
      isApplyingExternalValueRef.current = true
      instance.setValue(value)
      isApplyingExternalValueRef.current = false
    }
  }, [value])

  // Sync language changes
  useEffect(() => {
    const instance = editorRef.current
    const monaco = monacoRef.current
    if (!instance || !monaco) return

    const model = instance.getModel()
    if (model) {
      monaco.editor.setModelLanguage(model, language)
    }
  }, [language])

  if (loadError) {
    return (
      <div className="flex h-full flex-col bg-zinc-950">
        <div className="border-b border-zinc-800 bg-zinc-900 px-3 py-1.5 text-[11px] text-amber-300">
          Editor fallback activ ({loadError})
        </div>
        <textarea
          value={value}
          onChange={(e) => {
            const next = e.target.value
            const delta = Math.max(0, next.length - value.length)
            onContentChange?.(delta)
            onChange(next)
          }}
          spellCheck={false}
          className="h-full w-full flex-1 resize-none bg-zinc-950 p-4 font-mono text-sm text-zinc-100 focus:outline-none"
        />
      </div>
    )
  }

  return (
    <div className="relative h-full w-full bg-zinc-950">
      {!isReady && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-zinc-950 text-xs text-zinc-400">
          Se încarcă editorul de cod...
        </div>
      )}
      <div ref={containerRef} className="h-full w-full" />
    </div>
  )
}
