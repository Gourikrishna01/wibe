const AUTH_TOKEN_KEY = 'wibe_social_auth_token'

export function getAuthTokenStorageKey(): string {
  return AUTH_TOKEN_KEY
}

export function getStoredToken(): string | null {
  try {
    return sessionStorage.getItem(AUTH_TOKEN_KEY) ?? localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function hasSessionScopedToken(): boolean {
  try {
    return sessionStorage.getItem(AUTH_TOKEN_KEY) !== null
  } catch {
    return false
  }
}

export function setStoredToken(token: string, rememberMe: boolean): void {
  try {
    if (rememberMe) {
      sessionStorage.removeItem(AUTH_TOKEN_KEY)
      localStorage.setItem(AUTH_TOKEN_KEY, token)
    } else {
      sessionStorage.setItem(AUTH_TOKEN_KEY, token)
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY)
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
  } catch {
    // Ignore storage errors gracefully
  }
}

/**
 * Checks whether a JWT token is structurally malformed or past its exp timestamp.
 */
export function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split('.')
    if (parts.length !== 3 || !parts[1]) {
      return true
    }

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = JSON.parse(atob(padded)) as { exp?: unknown }

    if (typeof payload.exp !== 'number') {
      return false
    }

    return payload.exp * 1000 <= Date.now()
  } catch {
    return true
  }
}
