export default function ClassroomAnalyticsLoading() {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="h-4 w-28 animate-pulse rounded bg-zinc-200" />
            <div className="h-6 w-56 animate-pulse rounded bg-zinc-200" />
          </div>
          <div className="h-8 w-40 animate-pulse rounded-lg bg-zinc-200" />
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-zinc-200 bg-white p-5"
            />
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-xl border border-zinc-200 bg-white" />
          <div className="h-80 animate-pulse rounded-xl border border-zinc-200 bg-white" />
        </div>

        <div className="h-72 animate-pulse rounded-xl border border-zinc-200 bg-white" />
      </main>
    </div>
  )
}
