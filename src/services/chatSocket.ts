import { io, type Socket } from 'socket.io-client'
import { getStoredToken, isTokenExpired } from '../features/auth/tokenStorage'

const apiUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export interface SocketAckResponse<T = Record<string, unknown>> {
  status: 'ok' | 'error'
  message?: string
  data?: T
}

export function createChatSocket(): Socket | null {
  const token = getStoredToken()
  if (!token || isTokenExpired(token)) {
    return null
  }

  return io(apiUrl || undefined, {
    auth: { token },
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    timeout: 20000,
  })
}
