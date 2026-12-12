import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { handleRouteError } from '../../utils/httpError'
import {
  getConversationMessages,
  getUnreadMessagesCount,
  getUserConversations,
  markConversationRead,
  sendChatMessage,
  startOrGetConversation,
} from './chat.service'
import { getChatIo } from './chat.socket'
import type { MessageType } from './chat.types'

export const chatRouter = Router()

chatRouter.post('/conversations', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const participantId = (body.participantId ??
      body.recipientId ??
      body.userId ??
      '') as string

    const conversation = await startOrGetConversation(userId, participantId)
    res.json({
      status: 'ok',
      conversation,
    })
  } catch (err) {
    handleRouteError(err, res, 'chat:startConversation')
  }
})

chatRouter.get('/conversations/unread-count', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const unreadCount = await getUnreadMessagesCount(userId)
    res.json({
      status: 'ok',
      unreadCount,
    })
  } catch (err) {
    handleRouteError(err, res, 'chat:unreadCount')
  }
})

chatRouter.get('/conversations', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const conversations = await getUserConversations(userId)
    res.json({
      status: 'ok',
      conversations,
    })
  } catch (err) {
    handleRouteError(err, res, 'chat:listConversations')
  }
})

chatRouter.get('/conversations/:conversationId/messages', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const limitParam =
      typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined

    const messages = await getConversationMessages(
      userId,
      req.params.conversationId,
      limitParam,
    )

    res.json({
      status: 'ok',
      messages,
    })
  } catch (err) {
    handleRouteError(err, res, 'chat:getMessages')
  }
})

chatRouter.post('/conversations/:conversationId/messages', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const { saved, receiverId } = await sendChatMessage(
      userId,
      req.params.conversationId,
      body.message as string,
      (body.messageType ?? body.message_type ?? 'text') as MessageType,
    )

    const io = getChatIo()
    if (io) {
      io.to(`user:${userId}`).to(`user:${receiverId}`).emit('new_message', saved)
      try {
        const unreadCount = await getUnreadMessagesCount(receiverId)
        io.to(`user:${receiverId}`).emit('chat:unread_count', { unreadCount })
      } catch {
        // Non-fatal unread count sync
      }
    }

    res.status(201).json({
      status: 'ok',
      message: saved,
    })
  } catch (err) {
    handleRouteError(err, res, 'chat:sendMessage')
  }
})

chatRouter.patch('/conversations/:conversationId/read', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const result = await markConversationRead(userId, req.params.conversationId)

    const io = getChatIo()
    if (io) {
      if (result.updatedIds.length > 0) {
        io.to(`user:${result.otherUserId}`)
          .to(`user:${userId}`)
          .emit('messages_read', {
            conversationId: result.conversationId,
            readerId: result.readerId,
            messageIds: result.updatedIds,
          })
      }
      try {
        const unreadCount = await getUnreadMessagesCount(userId)
        io.to(`user:${userId}`).emit('chat:unread_count', { unreadCount })
      } catch {
        // Non-fatal unread count sync
      }
    }

    res.json({
      status: 'ok',
      conversationId: result.conversationId,
      updatedIds: result.updatedIds,
    })
  } catch (err) {
    handleRouteError(err, res, 'chat:markRead')
  }
})
