import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import { env } from '../../config/env'
import { HttpError } from '../../utils/httpError'
import { parseAllowedOrigins } from '../../app'
import { type AuthTokenClaims, verifyAuthToken } from '../auth/jwt'
import { registerCallSocketHandlers } from '../calls/call.socket'
import { ensureAndGetRawSettings } from '../settings/settings.repository'
import { findUserById } from '../users/user.repository'
import {
  assertConversationParticipant,
  getUnreadMessagesCount,
  markConversationRead,
  sendChatMessage,
} from './chat.service'
import type { MessageType } from './chat.types'
import {
  emitPresenceUpdate,
  getChatIo,
  isUserConnected,
  setChatIo,
} from './presenceRegistry'

interface AuthenticatedSocket extends Socket {
  data: {
    user?: AuthTokenClaims
  }
}

type AckCallback = (payload: Record<string, unknown>) => void

export { getChatIo }

function extractSocketToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.trim().replace(/^Bearer\s+/i, '')
  }

  const headerAuth = socket.handshake.headers.authorization
  if (typeof headerAuth === 'string' && headerAuth.trim().length > 0) {
    const parts = headerAuth.trim().split(/\s+/)
    if (parts.length === 2 && parts[0].toLowerCase() === 'bearer' && parts[1]) {
      return parts[1]
    }
  }

  return null
}

function toSafeSocketErrorMessage(err: unknown): string {
  if (err instanceof HttpError) {
    return err.message
  }
  return 'Unable to process chat request'
}

export function initChatSocket(httpServer: HttpServer): Server {
  const allowedOrigins = parseAllowedOrigins(env.clientOrigin)
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  })

  io.use(async (socket: AuthenticatedSocket, next) => {
    try {
      const token = extractSocketToken(socket)
      if (!token) {
        next(new Error('Authentication token is required'))
        return
      }

      const claims = verifyAuthToken(token)
      const user = await findUserById(claims.userId)
      if (!user) {
        next(new Error('Authenticated user not found'))
        return
      }

      socket.data.user = claims
      next()
    } catch {
      next(new Error('Invalid or expired authentication token'))
    }
  })

  io.on('connection', async (socket: AuthenticatedSocket) => {
    const userId = socket.data.user?.userId
    if (!userId) {
      socket.disconnect(true)
      return
    }

    const wasOnline = isUserConnected(userId)
    await socket.join(`user:${userId}`)
    registerCallSocketHandlers(io, socket, userId)

    if (!wasOnline) {
      try {
        const settings = await ensureAndGetRawSettings(userId)
        if (settings.privacy.showOnlineStatus) {
          emitPresenceUpdate(userId, true)
        }
      } catch {
        // Non-fatal presence broadcast failure
      }
    }

    socket.on(
      'join_conversation',
      async (payload: { conversationId?: string } | undefined, ack?: AckCallback) => {
        try {
          const conversationId = payload?.conversationId ?? ''
          await assertConversationParticipant(userId, conversationId)
          await socket.join(`conversation:${conversationId}`)
          ack?.({ status: 'ok', conversationId })
        } catch (err) {
          ack?.({ status: 'error', message: toSafeSocketErrorMessage(err) })
        }
      },
    )

    socket.on('leave_conversation', (payload: { conversationId?: string } | undefined) => {
      if (payload?.conversationId) {
        void socket.leave(`conversation:${payload.conversationId}`)
      }
    })

    socket.on(
      'send_message',
      async (
        payload:
          | {
              conversationId?: string
              message?: string
              messageType?: MessageType
            }
          | undefined,
        ack?: AckCallback,
      ) => {
        try {
          const { saved, receiverId } = await sendChatMessage(
            userId,
            payload?.conversationId ?? '',
            payload?.message ?? '',
            payload?.messageType ?? 'text',
          )

          io.to(`user:${userId}`).to(`user:${receiverId}`).emit('new_message', saved)
          try {
            const unreadCount = await getUnreadMessagesCount(receiverId)
            io.to(`user:${receiverId}`).emit('chat:unread_count', { unreadCount })
          } catch {
            // Non-fatal unread count sync
          }
          ack?.({ status: 'ok', message: saved })
        } catch (err) {
          ack?.({ status: 'error', message: toSafeSocketErrorMessage(err) })
        }
      },
    )

    socket.on(
      'mark_read',
      async (payload: { conversationId?: string } | undefined, ack?: AckCallback) => {
        try {
          const result = await markConversationRead(userId, payload?.conversationId ?? '')

          if (result.updatedIds.length > 0) {
            const eventPayload = {
              conversationId: result.conversationId,
              readerId: result.readerId,
              messageIds: result.updatedIds,
            }
            io.to(`user:${result.otherUserId}`).to(`user:${userId}`).emit('messages_read', eventPayload)
          }

          try {
            const unreadCount = await getUnreadMessagesCount(userId)
            io.to(`user:${userId}`).emit('chat:unread_count', { unreadCount })
          } catch {
            // Non-fatal unread count sync
          }

          ack?.({ status: 'ok', updatedIds: result.updatedIds })
        } catch (err) {
          ack?.({ status: 'error', message: toSafeSocketErrorMessage(err) })
        }
      },
    )
    socket.on('disconnect', () => {
      if (!isUserConnected(userId)) {
        emitPresenceUpdate(userId, false)
      }
    })
  })

  setChatIo(io)
  return io
}
