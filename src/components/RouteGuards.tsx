import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-[#F4F6FB] text-slate-700 dark:bg-[#060A1A] dark:text-slate-200">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/85 px-5 py-3.5 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/80">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
        <span className="text-sm font-medium">Verifying your session...</span>
      </div>
    </div>
  )
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isInitializing } = useAuth()
  const location = useLocation()

  if (isInitializing) {
    return <AuthLoadingScreen />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return <>{children}</>
}

export function GuestRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isInitializing } = useAuth()

  if (isInitializing) {
    return <AuthLoadingScreen />
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  return <>{children}</>
}
