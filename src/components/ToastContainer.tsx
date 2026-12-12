import { useNotifications } from '../hooks/useNotifications'

export function ToastContainer() {
  const { notifications, dismissNotification } = useNotifications()

  if (notifications.length === 0) {
    return null
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
    >
      {notifications.map((item) => {
        const tone =
          item.kind === 'success'
            ? 'border-emerald-300 bg-white/95 text-emerald-900 shadow-slate-900/10 dark:border-emerald-400/30 dark:bg-slate-900/95 dark:text-emerald-100 dark:shadow-emerald-950/50'
            : item.kind === 'error'
              ? 'border-rose-300 bg-white/95 text-rose-900 shadow-slate-900/10 dark:border-rose-400/30 dark:bg-slate-900/95 dark:text-rose-100 dark:shadow-rose-950/50'
              : 'border-violet-300 bg-white/95 text-slate-900 shadow-slate-900/10 dark:border-violet-400/30 dark:bg-slate-900/95 dark:text-slate-100 dark:shadow-violet-950/50'

        const dotTone =
          item.kind === 'success'
            ? 'bg-emerald-500 dark:bg-emerald-400'
            : item.kind === 'error'
              ? 'bg-rose-500 dark:bg-rose-400'
              : 'bg-violet-500 dark:bg-violet-400'

        return (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-xl backdrop-blur-xl ${tone}`}
          >
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotTone}`} />
            <p className="flex-1 text-sm leading-snug">{item.message}</p>
            <button
              type="button"
              onClick={() => dismissNotification(item.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md p-0.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )
      })}
    </div>
  )
}
