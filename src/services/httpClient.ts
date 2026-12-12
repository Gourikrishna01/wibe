import axios from 'axios'
import {
  clearStoredToken,
  getStoredToken,
  isTokenExpired,
} from '../features/auth/tokenStorage'
import type { ApiErrorResponse } from '../types/auth'

const apiUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export function resolveMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) {
    return null
  }
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('blob:')) {
    return pathOrUrl
  }
  if (pathOrUrl.startsWith('/')) {
    return `${apiUrl}${pathOrUrl}`
  }
  return pathOrUrl
}

let onUnauthorizedCallback: ((reason: string) => void) | null = null

export function setUnauthorizedHandler(
  handler: ((reason: string) => void) | null,
): void {
  onUnauthorizedCallback = handler
}

export const httpClient = axios.create({
  baseURL: apiUrl,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 45_000,
})

httpClient.interceptors.request.use((config) => {
  const token = getStoredToken()
  if (token) {
    if (isTokenExpired(token)) {
      clearStoredToken()
    } else {
      config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

httpClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status
      const url = error.config?.url ?? ''
      const isAuthCredentialAttempt =
        url.includes('/api/auth/login') || url.includes('/api/auth/register')

      if (status === 401 && !isAuthCredentialAttempt) {
        clearStoredToken()
        const serverMsg = (error.response?.data as ApiErrorResponse | undefined)?.message
        onUnauthorizedCallback?.(
          serverMsg || 'Your session has expired. Please sign in again.',
        )
      }
    }

    return Promise.reject(error)
  },
)

export function extractApiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const serverMessage = error.response?.data?.message
    if (typeof serverMessage === 'string' && serverMessage.trim().length > 0) {
      return serverMessage
    }

    if (error.code === 'ECONNABORTED') {
      return 'Request timed out. Please try again.'
    }

    if (!error.response) {
      return 'Unable to reach the server. Please check that the backend is running.'
    }
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallback
}
