import type { ReactNode } from 'react'
import { ThemeToggle } from './ThemeToggle'

interface AuthLayoutProps {
  title: string
  subtitle: string
  children: ReactNode
  footer: ReactNode
}

const highlights = [
  {
    title: 'Authentic social & dating',
    description: 'Discover people nearby and share moments without noise.',
  },
  {
    title: 'Verified account security',
    description: 'Protected with bcrypt password hashing and signed JWT sessions.',
  },
  {
    title: 'Seamless across devices',
    description: 'Crafted for fast, fluid experiences on desktop, tablet, and mobile.',
  },
]

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="relative min-h-svh overflow-hidden bg-[#F4F6FB] text-slate-900 transition-colors duration-200 dark:bg-[#060A1A] dark:text-slate-100">
      {/* Ambient purple/blue gradient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -left-32 h-96 w-96 rounded-full bg-violet-500/15 blur-[120px] dark:bg-violet-600/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 -right-32 h-[28rem] w-[28rem] rounded-full bg-blue-500/15 blur-[130px] dark:bg-blue-600/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-indigo-500/10 blur-[120px] dark:bg-indigo-500/15"
      />

      <div className="relative mx-auto flex max-w-6xl justify-end px-4 pt-4 sm:px-6 lg:px-8">
        <ThemeToggle />
      </div>

      <main className="relative mx-auto flex min-h-[calc(100svh-3.75rem)] max-w-6xl items-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Brand & Showcase Panel */}
          <section className="space-y-7 lg:col-span-6">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-violet-300 bg-violet-100/80 px-3.5 py-1.5 backdrop-blur-md dark:border-violet-400/25 dark:bg-violet-500/10">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-tr from-violet-500 to-blue-500 text-xs font-bold text-white shadow-sm">
                W
              </span>
              <span className="bg-gradient-to-r from-violet-700 via-indigo-700 to-blue-700 bg-clip-text text-sm font-semibold tracking-wide text-transparent dark:from-violet-200 dark:via-indigo-200 dark:to-blue-200">
                WibeSocial
              </span>
            </div>

            <div className="space-y-4">
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl dark:text-white">
                Where your{' '}
                <span className="bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 bg-clip-text text-transparent dark:from-violet-400 dark:via-indigo-300 dark:to-blue-400">
                  social circle
                </span>{' '}
                and spark meet.
              </h1>
              <p className="max-w-lg text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                Join WibeSocial to build genuine connections, explore dating
                matches tailored to your vibe, and stay close to the people who
                matter.
              </p>
            </div>

            <div className="hidden gap-3.5 sm:grid sm:grid-cols-3 lg:grid-cols-1">
              {highlights.map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200/90 bg-white/80 p-4 shadow-sm backdrop-blur-md transition hover:border-violet-300 dark:border-white/8 dark:bg-slate-900/50 dark:hover:border-violet-400/25"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="h-2 w-2 rounded-full bg-gradient-to-r from-violet-500 to-blue-500 dark:from-violet-400 dark:to-blue-400" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h2>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Form Card */}
          <section className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white/90 p-6 shadow-2xl shadow-slate-900/10 backdrop-blur-2xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75 dark:shadow-[0_24px_80px_-20px_rgba(15,23,42,0.95)]">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-violet-500 via-indigo-500 to-blue-500"
              />

              <header className="mb-6 space-y-1.5">
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {title}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
              </header>

              {children}

              <footer className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-slate-500 dark:border-white/10 dark:text-slate-400">
                {footer}
              </footer>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
