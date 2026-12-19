'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import ConfirmModal from '../../../components/ConfirmModal'
import { deleteClassroomAction } from './actions'

export default function DeleteClassroomButton({
  classroomId,
  classroomName,
}: {
  classroomId: string
  classroomName: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleConfirmDelete() {
    setError(null)
    setIsDeleting(true)
    const res = await deleteClassroomAction(classroomId)
    setIsDeleting(false)

    if (!res.ok) {
      setError(res.error)
      setOpen(false)
      return
    }

    setOpen(false)
    router.push(
      `/dashboard?success=${encodeURIComponent(`Clasa „${classroomName}” a fost ștearsă.`)}`
    )
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:border-rose-300 hover:bg-rose-100"
      >
        Șterge clasa
      </button>

      {error && (
        <span className="text-xs font-medium text-rose-600" role="alert">
          {error}
        </span>
      )}

      <ConfirmModal
        open={open}
        title="Ștergi această clasă?"
        description={`Ești sigur că vrei să ștergi definitiv clasa „${classroomName}”? Elevii vor fi dezasociați (conturile lor rămân intacte), iar temele, problemele custom și materialele clasei vor fi șterse. Problemele din catalogul public nu sunt afectate.`}
        confirmLabel="Șterge definitiv"
        isLoading={isDeleting}
        onCancel={() => setOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  )
}
