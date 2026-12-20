import Link from 'next/link'
import LoginForm from './LoginForm'

export default async function LoginPage(props: {
  searchParams: Promise<{ message?: string }>
}) {
  const searchParams = await props.searchParams

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-4 font-sans antialiased">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-zinc-200">
        <div className="p-8">
          <div className="mb-8 text-center">
            <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900">
              Bine ai revenit
            </h1>
            <p className="mt-2 text-sm text-zinc-500">Autentifică-te în Platforma Educațională</p>
          </div>

          <LoginForm initialMessage={searchParams?.message} />

          <p className="mt-6 text-center text-sm text-zinc-600">
            Nu ai cont?{' '}
            <Link href="/signup" className="font-semibold text-zinc-900 hover:underline">
              Creează unul aici
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
