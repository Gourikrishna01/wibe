import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  clearStoredToken,
  getAuthTokenStorageKey,
  getStoredToken,
  hasSessionScopedToken,
  isTokenExpired,
  setStoredToken,
} from '../features/auth/tokenStorage'
import { useNotifications } from '../hooks/useNotifications'
import {
  fetchCurrentUser,
  loginAccount,
  registerAccount,
} from '../services/authApi'
import { setUnauthorizedHandler } from '../services/httpClient'
import type { AuthUser, LoginPayload, RegisterPayload } from '../types/auth'
import { AuthContext } from './authContextValue'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isInitializing, setIsInitializing] = useState<boolean>(true)
  const { notifyError, notifyInfo, notifySuccess } = useNotifications()

  const handleSessionInvalid = useCallback(
    (reason: string) => {
      clearStoredToken()
      setUser(null)
      notifyError(reason)
    },
    [notifyError],
  )

  useEffect(() => {
    setUnauthorizedHandler(handleSessionInvalid)
    return () => {
      setUnauthorizedHandler(null)
    }
  }, [handleSessionInvalid])

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      return null
    }

    if (isTokenExpired(token)) {
      handleSessionInvalid('Your session has expired. Please sign in again.')
      return null
    }

    const response = await fetchCurrentUser()
    setUser(response.user)
    return response.user
  }, [handleSessionInvalid])

  useEffect(() => {
    let active = true

    async function bootstrapAuth() {
      const token = getStoredToken()
      if (!token) {
        if (active) {
          setIsInitializing(false)
        }
        return
      }

      if (isTokenExpired(token)) {
        if (active) {
          handleSessionInvalid('Your session has expired. Please sign in again.')
          setIsInitializing(false)
        }
        return
      }

      try {
        const response = await fetchCurrentUser()
        if (active) {
          setUser(response.user)
        }
      } catch {
        if (active) {
          clearStoredToken()
          setUser(null)
        }
      } finally {
        if (active) {
          setIsInitializing(false)
        }
      }
    }

    void bootstrapAuth()

    return () => {
      active = false
    }
  }, [handleSessionInvalid])

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.storageArea !== localStorage) {
        return
      }
      if (event.key !== null && event.key !== getAuthTokenStorageKey()) {
        return
      }
      if (hasSessionScopedToken()) {
        return
      }
      void refreshUser().catch(() => {
        setUser(null)
      })
    }

    window.addEventListener('storage', handleStorageChange)
    return () => {
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [refreshUser])

  const login = useCallback(
    async (payload: LoginPayload, rememberMe: boolean): Promise<AuthUser> => {
      const response = await loginAccount(payload)
      setStoredToken(response.token, rememberMe)
      setUser(response.user)
      notifySuccess(`Welcome back, ${response.user.fullName}!`)
      return response.user
    },
    [notifySuccess],
  )

  const register = useCallback(
    async (payload: RegisterPayload): Promise<AuthUser> => {
      const response = await registerAccount(payload)
      notifySuccess('Account created successfully. Please sign in.')
      return response.user
    },
    [notifySuccess],
  )

  const logout = useCallback(
    (options?: { silent?: boolean }) => {
      clearStoredToken()
      setUser(null)
      if (!options?.silent) {
        notifyInfo('You have been signed out.')
      }
    },
    [notifyInfo],
  )

  const setAuthenticatedUser = useCallback((nextUser: AuthUser) => {
    setUser(nextUser)
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: user !== null,
      isInitializing,
      login,
      register,
      logout,
      refreshUser,
      setAuthenticatedUser,
    }),
    [user, isInitializing, login, register, logout, refreshUser, setAuthenticatedUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
