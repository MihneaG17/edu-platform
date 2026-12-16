export default function CatalogLoading() {
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-6 py-10">
      <div className="space-y-2">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-zinc-200" />
        <div className="h-4 w-96 animate-pulse rounded bg-zinc-200" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[220px] animate-pulse rounded-xl border border-zinc-200 bg-white" />
        ))}
      </div>
    </main>
  )
}
