import type {
  MarkAllNotificationsReadResponse,
  MarkNotificationReadResponse,
  NotificationsListResponse,
  UnreadCountResponse,
} from '../types/notifications'
import { httpClient } from './httpClient'

export async function fetchNotifications(
  limit = 50,
): Promise<NotificationsListResponse> {
  const response = await httpClient.get<NotificationsListResponse>(
    '/api/notifications',
    { params: { limit } },
  )
  return response.data
}

export async function fetchUnreadNotificationCount(): Promise<number> {
  const response = await httpClient.get<UnreadCountResponse>(
    '/api/notifications/unread-count',
  )
  return response.data.unreadCount
}

export async function markNotificationRead(
  notificationId: string,
): Promise<MarkNotificationReadResponse> {
  const response = await httpClient.put<MarkNotificationReadResponse>(
    `/api/notifications/${notificationId}/read`,
  )
  return response.data
}

export async function markAllNotificationsRead(): Promise<MarkAllNotificationsReadResponse> {
  const response = await httpClient.put<MarkAllNotificationsReadResponse>(
    '/api/notifications/read-all',
  )
  return response.data
}
