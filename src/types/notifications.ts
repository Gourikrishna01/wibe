export type UserNotificationType =
  | 'new_message'
  | 'incoming_call'
  | 'missed_call'
  | 'profile_updated'
  | 'account_welcome'

export interface NotificationSender {
  id: string
  fullName: string
  username: string
  profileImage: string | null
}

export interface UserNotification {
  id: string
  userId: string
  senderId: string | null
  type: UserNotificationType
  title: string
  message: string
  entityId: string | null
  isRead: boolean
  createdAt: string
  sender: NotificationSender | null
}

export interface NotificationsListResponse {
  status: 'ok'
  notifications: UserNotification[]
  unreadCount: number
}

export interface UnreadCountResponse {
  status: 'ok'
  unreadCount: number
}

export interface MarkNotificationReadResponse {
  status: 'ok'
  notificationId: string
  unreadCount: number
}

export interface MarkAllNotificationsReadResponse {
  status: 'ok'
  updatedCount: number
  unreadCount: number
}
