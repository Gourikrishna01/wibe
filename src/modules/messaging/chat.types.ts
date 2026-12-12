import { HttpError } from '../../utils/httpError'

export type MessageType = 'text'

export interface ChatParticipant {
  id: string
  fullName: string
  username: string
  profileImage: string | null
  isOnline: boolean
}

export interface ChatMessage {
  id: string
  conversationId: string
  senderId: string
  receiverId: string
  message: string
  messageType: MessageType
  isRead: boolean
  createdAt: string
}

export interface ConversationSummary {
  id: string
  participant: ChatParticipant
  lastMessage: ChatMessage | null
  unreadCount: number
  lastMessageAt: string
  createdAt: string
}

export interface ConversationRecord {
  id: string
  userOneId: string
  userTwoId: string
  lastMessageAt: string
  createdAt: string
}

export class ChatValidationError extends HttpError {
  constructor(message: string) {
    super(message, 400)
    this.name = 'ChatValidationError'
  }
}

export class ChatForbiddenError extends HttpError {
  constructor(message = 'You do not have access to this conversation') {
    super(message, 403)
    this.name = 'ChatForbiddenError'
  }
}

export class ChatNotFoundError extends HttpError {
  constructor(message = 'Conversation not found') {
    super(message, 404)
    this.name = 'ChatNotFoundError'
  }
}
