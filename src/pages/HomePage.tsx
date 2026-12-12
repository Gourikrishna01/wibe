import { useApiHealth } from '../hooks/useApiHealth'

const areas = [
  'Profiles and social feed',
  'Dating discovery',
  'Messaging',
  'Audio and video calls',
]

export function HomePage() {
  const health = useApiHealth()

  const statusLabel =
    health.status === 'loading'
      ? 'Checking API…'
      : health.status === 'ok'
        ? 'API connected'
        : 'API unreachable'

  return (
    <main className="min-h-svh bg-[#F4F6FB] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center px-6 py-16">
        <p className="text-sm font-medium tracking-wide text-violet-600 dark:text-violet-300">
          WibeSocial
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
          Calling, social, and dating — project foundation
        </h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
          React, TypeScript, and Tailwind on the client. Express and PostgreSQL
          on the server.
        </p>

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center gap-3">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                health.status === 'ok'
                  ? 'bg-emerald-500 dark:bg-emerald-400'
                  : health.status === 'error'
                    ? 'bg-rose-500 dark:bg-rose-400'
                    : 'bg-amber-400 dark:bg-amber-300'
              }`}
            />
            <p className="font-medium text-slate-900 dark:text-white">{statusLabel}</p>
          </div>
          {health.status === 'ok' && (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              {health.data.service} · {health.data.status} ·{' '}
              {health.data.timestamp}
            </p>
          )}
          {health.status === 'error' && (
            <p className="mt-3 text-sm text-rose-600 dark:text-rose-300">{health.error}</p>
          )}
        </div>

        <p className="mt-8 text-sm font-medium text-slate-500 dark:text-slate-400">Planned areas</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {areas.map((area) => (
            <li
              key={area}
              className="rounded-xl border border-slate-200 bg-white/75 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-transparent dark:text-slate-300"
            >
              {area}
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
