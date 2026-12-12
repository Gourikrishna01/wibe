import type {
  ChatMessage,
  ConversationItem,
  ConversationsResponse,
  MarkReadResponse,
  MessagesResponse,
  SendMessageResponse,
  StartConversationResponse,
} from '../types/chat'
import { httpClient } from './httpClient'

export async function startOrGetConversation(
  participantId: string,
): Promise<ConversationItem> {
  const response = await httpClient.post<StartConversationResponse>(
    '/api/conversations',
    { participantId },
  )
  return response.data.conversation
}

export async function fetchConversations(): Promise<ConversationItem[]> {
  const response = await httpClient.get<ConversationsResponse>(
    '/api/conversations',
  )
  return response.data.conversations
}

export async function fetchConversationMessages(
  conversationId: string,
  limit = 100,
): Promise<ChatMessage[]> {
  const response = await httpClient.get<MessagesResponse>(
    `/api/conversations/${conversationId}/messages`,
    { params: { limit } },
  )
  return response.data.messages
}

export async function sendConversationMessageRest(
  conversationId: string,
  message: string,
): Promise<ChatMessage> {
  const response = await httpClient.post<SendMessageResponse>(
    `/api/conversations/${conversationId}/messages`,
    { message, messageType: 'text' },
  )
  return response.data.message
}

export async function markConversationAsRead(
  conversationId: string,
): Promise<MarkReadResponse> {
  const response = await httpClient.patch<MarkReadResponse>(
    `/api/conversations/${conversationId}/read`,
  )
  return response.data
}

export async function fetchUnreadMessagesCount(): Promise<number> {
  const response = await httpClient.get<{ status: 'ok'; unreadCount: number }>(
    '/api/conversations/unread-count',
  )
  return response.data.unreadCount
}
