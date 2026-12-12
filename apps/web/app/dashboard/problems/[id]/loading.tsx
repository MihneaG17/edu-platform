export default function ProblemLoading() {
    return (
        <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900">
            <header className="border-b border-zinc-200 bg-white">
                <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-4">
                        <div className="h-4 w-28 animate-pulse rounded bg-zinc-200" />
                        <div className="h-6 w-52 animate-pulse rounded bg-zinc-200" />
                    </div>
                    <div className="h-4 w-36 animate-pulse rounded bg-zinc-200" />
                </div>
            </header>

            <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
                <div className="h-56 animate-pulse rounded-xl border border-zinc-200 bg-white p-6" />

                <div className="grid items-start gap-6 lg:grid-cols-3">
                    <div className="h-[472px] animate-pulse rounded-xl border border-zinc-200 bg-white lg:col-span-2" />
                    <div className="h-[472px] animate-pulse rounded-xl border border-dashed border-zinc-300 bg-white" />
                </div>
            </main>
        </div>
    )
}
