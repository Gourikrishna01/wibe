import type { ChatMessage } from '../../types/chat'

type MessageWithOptionalSnakeSender = Pick<ChatMessage, 'senderId'> & {
  sender_id?: string | number | null
}

function normalizeId(raw: string | number | null | undefined): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return String(raw)
  }
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase()
    return normalized.length > 0 ? normalized : null
  }
  return null
}

/**
 * Extracts and normalizes the sender identifier from a chat message object.
 * Supports ChatMessage (`senderId`) and Wibe SDK message payloads (`sender_id`).
 */
export function getMessageSenderId(
  message: MessageWithOptionalSnakeSender,
): string | null {
  return normalizeId(message.senderId) ?? normalizeId(message.sender_id)
}

/**
 * Determines whether a message was sent by the currently authenticated user
 * strictly by comparing `senderId` to `currentUserId` (never `receiverId`).
 */
export function isMessageSentByUser(
  message: MessageWithOptionalSnakeSender,
  currentUserId: string | null | undefined,
): boolean {
  if (typeof currentUserId !== 'string') {
    return false
  }
  const normalizedCurrentUserId = currentUserId.trim().toLowerCase()
  if (!normalizedCurrentUserId) {
    return false
  }
  const normalizedSenderId = getMessageSenderId(message)
  if (!normalizedSenderId) {
    return false
  }
  return normalizedSenderId === normalizedCurrentUserId
}
