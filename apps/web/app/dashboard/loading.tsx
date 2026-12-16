export default function DashboardLoading() {
    return (
        <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
            <div className="space-y-2">
                <div className="h-8 w-48 animate-pulse rounded-lg bg-zinc-200" />
                <div className="h-4 w-72 animate-pulse rounded bg-zinc-200" />
            </div>

            <div className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-white" />

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((item) => (
                    <div
                        key={item}
                        className="h-[176px] animate-pulse rounded-xl border border-zinc-200 bg-white p-6"
                    />
                ))}
            </div>
        </main>
    )
}
