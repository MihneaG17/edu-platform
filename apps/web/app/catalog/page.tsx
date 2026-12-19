import { fetchLaravelApi } from '../../utils/api/server'
import CatalogExplorer, {
  type CatalogGrade,
  type CatalogProblemItem,
} from './CatalogExplorer'

export default async function CatalogPage() {
  let grades: CatalogGrade[] = []
  let problems: CatalogProblemItem[] = []
  let apiError: string | null = null

  try {
    const [catalogData, problemsData] = await Promise.all([
      fetchLaravelApi<{ grades: CatalogGrade[] }>('/api/catalog'),
      fetchLaravelApi<{ problems: CatalogProblemItem[] }>('/api/catalog/problems'),
    ])
    grades = catalogData.grades
    problems = problemsData.problems
  } catch {
    apiError = 'Nu s-a putut încărca catalogul public. Verifică API-ul Laravel.'
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900">
            Catalog Public de Lecții &amp; Probleme
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Parcurge lecțiile teoretice pe clase și capitole sau caută și filtrează rapid problemele
            publice pentru a le rezolva cu evaluatorul automat (C++ &amp; Python) și Tutorul AI
            Socratic.
          </p>
        </div>
      </div>

      {apiError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          {apiError}
        </div>
      )}

      {grades.length === 0 && problems.length === 0 && !apiError ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center text-sm text-zinc-500">
          Catalogul nu are lecții încă. Rulează `php artisan db:seed --class=CurriculumSeeder`.
        </div>
      ) : (
        <CatalogExplorer grades={grades} problems={problems} />
      )}
    </main>
  )
}
