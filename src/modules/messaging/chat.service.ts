import {
  createAndEmitNotification,
  markSenderMessageNotificationsAsRead,
} from '../notifications/notification.service'
import {
  ensureAndGetRawSettings,
  isBlockedBetween,
} from '../settings/settings.repository'
import { findPublicProfileById } from '../users/user.repository'
import {
  countUnreadMessagesForUser,
  findConversationByParticipants,
  findConversationRecordById,
  findConversationSummaryById,
  findMessagesByConversationId,
  findOrCreateConversationRecord,
  findUserConversations,
  insertMessageRecord,
  markConversationMessagesRead,
} from './chat.repository'
import {
  ChatForbiddenError,
  ChatNotFoundError,
  ChatValidationError,
  type ChatMessage,
  type ConversationRecord,
  type ConversationSummary,
  type MessageType,
} from './chat.types'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function assertValidUuid(value: string, label: string): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new ChatValidationError(`Invalid ${label} format`)
  }
  return value.trim()
}

export async function assertConversationParticipant(
  userId: string,
  conversationId: string,
): Promise<ConversationRecord> {
  const cleanId = assertValidUuid(conversationId, 'conversation id')
  const conversation = await findConversationRecordById(cleanId)

  if (!conversation) {
    throw new ChatNotFoundError('Conversation not found')
  }

  if (conversation.userOneId !== userId && conversation.userTwoId !== userId) {
    throw new ChatForbiddenError('You do not have access to this conversation')
  }

  return conversation
}

export async function startOrGetConversation(
  currentUserId: string,
  rawParticipantId: string,
): Promise<ConversationSummary> {
  const participantId = assertValidUuid(rawParticipantId, 'participant id')

  if (participantId.toLowerCase() === currentUserId.toLowerCase()) {
    throw new ChatValidationError('You cannot start a conversation with yourself')
  }

  const targetUser = await findPublicProfileById(participantId)
  if (!targetUser) {
    throw new ChatNotFoundError('Recipient user not found')
  }

  const blocked = await isBlockedBetween(currentUserId, targetUser.id)
  if (blocked) {
    throw new ChatForbiddenError('Messaging is blocked between these users')
  }

  const existingPair = await findConversationByParticipants(currentUserId, targetUser.id)
  const targetSettings = await ensureAndGetRawSettings(targetUser.id)
  if (targetSettings.privacy.whoCanMessage === 'nobody') {
    throw new ChatForbiddenError('This user is not accepting messages')
  }
  if (targetSettings.privacy.whoCanMessage === 'connections' && !existingPair) {
    throw new ChatForbiddenError(
      'This user only accepts messages from existing connections',
    )
  }

  const record = await findOrCreateConversationRecord(currentUserId, targetUser.id)
  const summary = await findConversationSummaryById(record.id, currentUserId)

  if (!summary) {
    throw new ChatNotFoundError('Conversation not found')
  }

  return summary
}

export async function getUserConversations(
  currentUserId: string,
): Promise<ConversationSummary[]> {
  return findUserConversations(currentUserId)
}

export async function getConversationMessages(
  currentUserId: string,
  conversationId: string,
  rawLimit?: number,
): Promise<ChatMessage[]> {
  const conversation = await assertConversationParticipant(currentUserId, conversationId)
  const limit =
    typeof rawLimit === 'number' && Number.isInteger(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 200)
      : 100

  return findMessagesByConversationId(conversation.id, limit)
}

export async function sendChatMessage(
  currentUserId: string,
  conversationId: string,
  rawMessage: string,
  messageType: MessageType = 'text',
): Promise<{ saved: ChatMessage; receiverId: string }> {
  const conversation = await assertConversationParticipant(currentUserId, conversationId)

  if (messageType !== 'text') {
    throw new ChatValidationError('Only text messages are supported')
  }

  if (typeof rawMessage !== 'string') {
    throw new ChatValidationError('Message must be a string')
  }

  const trimmed = rawMessage.trim()
  if (trimmed.length === 0) {
    throw new ChatValidationError('Message cannot be empty')
  }

  if (trimmed.length > 4000) {
    throw new ChatValidationError('Message must be 4000 characters or less')
  }

  const receiverId =
    conversation.userOneId === currentUserId
      ? conversation.userTwoId
      : conversation.userOneId

  const blocked = await isBlockedBetween(currentUserId, receiverId)
  if (blocked) {
    throw new ChatForbiddenError('Messaging is blocked between these users')
  }

  const receiverSettings = await ensureAndGetRawSettings(receiverId)
  if (receiverSettings.privacy.whoCanMessage === 'nobody') {
    throw new ChatForbiddenError('This user is not accepting messages')
  }

  const saved = await insertMessageRecord(
    conversation.id,
    currentUserId,
    receiverId,
    trimmed,
    messageType,
  )

  try {
    const senderProfile = await findPublicProfileById(currentUserId)
    const senderName = senderProfile?.fullName ?? 'Someone'
    const preview =
      trimmed.length > 100 ? `${trimmed.slice(0, 97)}...` : trimmed

    await createAndEmitNotification({
      userId: receiverId,
      senderId: currentUserId,
      type: 'new_message',
      title: `New message from ${senderName}`,
      message: preview,
      entityId: saved.id,
    })
  } catch {
    // Notification failure must not break message delivery
  }

  return { saved, receiverId }
}

export async function getUnreadMessagesCount(userId: string): Promise<number> {
  return countUnreadMessagesForUser(userId)
}

export async function markConversationRead(
  currentUserId: string,
  conversationId: string,
): Promise<{
  conversationId: string
  readerId: string
  otherUserId: string
  updatedIds: string[]
}> {
  const conversation = await assertConversationParticipant(currentUserId, conversationId)
  const updatedIds = await markConversationMessagesRead(conversation.id, currentUserId)
  const otherUserId =
    conversation.userOneId === currentUserId
      ? conversation.userTwoId
      : conversation.userOneId

  try {
    await markSenderMessageNotificationsAsRead(currentUserId, otherUserId)
  } catch {
    // Non-fatal notification sync failure
  }

  return {
    conversationId: conversation.id,
    readerId: currentUserId,
    otherUserId,
    updatedIds,
  }
}
