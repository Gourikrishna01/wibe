import { createContext } from 'react'
import type { AuthUser, LoginPayload, RegisterPayload } from '../types/auth'

export interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  isInitializing: boolean
  login: (payload: LoginPayload, rememberMe: boolean) => Promise<AuthUser>
  register: (payload: RegisterPayload) => Promise<AuthUser>
  logout: (options?: { silent?: boolean }) => void
  refreshUser: () => Promise<AuthUser | null>
  setAuthenticatedUser: (user: AuthUser) => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
