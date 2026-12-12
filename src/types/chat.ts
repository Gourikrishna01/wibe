export type MessageType = 'text'

export interface ChatParticipant {
  id: string
  fullName: string
  username: string
  profileImage: string | null
  isOnline?: boolean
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

export interface ConversationItem {
  id: string
  participant: ChatParticipant
  lastMessage: ChatMessage | null
  unreadCount: number
  lastMessageAt: string
  createdAt: string
}

export interface StartConversationResponse {
  status: 'ok'
  conversation: ConversationItem
}

export interface ConversationsResponse {
  status: 'ok'
  conversations: ConversationItem[]
}

export interface MessagesResponse {
  status: 'ok'
  messages: ChatMessage[]
}

export interface SendMessageResponse {
  status: 'ok'
  message: ChatMessage
}

export interface MarkReadResponse {
  status: 'ok'
  conversationId: string
  updatedIds: string[]
}

export interface MessagesReadEvent {
  conversationId: string
  readerId: string
  messageIds: string[]
}
