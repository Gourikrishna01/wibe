import { HttpError } from '../../utils/httpError'

export type NotificationType =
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

export interface NotificationRecord {
  id: string
  userId: string
  senderId: string | null
  type: NotificationType
  title: string
  message: string
  entityId: string | null
  isRead: boolean
  createdAt: string
  sender: NotificationSender | null
}

export interface CreateNotificationInput {
  userId: string
  senderId: string | null
  type: NotificationType
  title: string
  message: string
  entityId?: string | null
}

export class NotificationValidationError extends HttpError {
  constructor(message: string) {
    super(message, 400)
    this.name = 'NotificationValidationError'
  }
}

export class NotificationNotFoundError extends HttpError {
  constructor(message = 'Notification not found') {
    super(message, 404)
    this.name = 'NotificationNotFoundError'
  }
}
