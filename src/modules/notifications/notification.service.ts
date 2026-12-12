import { getChatIo } from '../messaging/presenceRegistry'
import { ensureAndGetRawSettings } from '../settings/settings.repository'
import {
  countUnreadNotificationsByUser,
  findNotificationsByUser,
  insertNotificationRecord,
  markAllNotificationsReadForUser,
  markNotificationReadForUser,
  markSenderMessageNotificationsReadForUser,
} from './notification.repository'
import {
  NotificationNotFoundError,
  NotificationValidationError,
  type CreateNotificationInput,
  type NotificationRecord,
} from './notification.types'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function createAndEmitNotification(
  input: CreateNotificationInput,
): Promise<NotificationRecord | null> {
  if (
    input.type === 'new_message' ||
    input.type === 'incoming_call' ||
    input.type === 'missed_call'
  ) {
    const recipientSettings = await ensureAndGetRawSettings(input.userId)
    if (
      input.type === 'new_message' &&
      !recipientSettings.notifications.messageNotifications
    ) {
      return null
    }
    if (
      input.type === 'incoming_call' &&
      !recipientSettings.notifications.incomingCallNotifications
    ) {
      return null
    }
    if (
      input.type === 'missed_call' &&
      !recipientSettings.notifications.missedCallNotifications
    ) {
      return null
    }
  }

  const created = await insertNotificationRecord(input)
  if (!created) {
    return null
  }

  const io = getChatIo()
  if (io) {
    const unreadCount = await countUnreadNotificationsByUser(input.userId)
    io.to(`user:${input.userId}`).emit('notification:new', {
      notification: created,
      unreadCount,
    })
  }

  return created
}

export async function getUserNotifications(
  userId: string,
  rawLimit?: number,
): Promise<{ notifications: NotificationRecord[]; unreadCount: number }> {
  const limit =
    typeof rawLimit === 'number' && Number.isInteger(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 100)
      : 50

  const [notifications, unreadCount] = await Promise.all([
    findNotificationsByUser(userId, limit),
    countUnreadNotificationsByUser(userId),
  ])

  return { notifications, unreadCount }
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  return countUnreadNotificationsByUser(userId)
}

export async function markNotificationAsRead(
  userId: string,
  rawNotificationId: string,
): Promise<{ notificationId: string; unreadCount: number }> {
  const notificationId = rawNotificationId?.trim() ?? ''
  if (!UUID_REGEX.test(notificationId)) {
    throw new NotificationValidationError('Invalid notification id format')
  }

  const updated = await markNotificationReadForUser(notificationId, userId)
  if (!updated) {
    throw new NotificationNotFoundError('Notification not found')
  }

  const unreadCount = await countUnreadNotificationsByUser(userId)
  const io = getChatIo()
  if (io) {
    io.to(`user:${userId}`).emit('notification:unread_count', { unreadCount })
  }

  return { notificationId, unreadCount }
}

export async function markAllNotificationsAsRead(
  userId: string,
): Promise<{ updatedCount: number; unreadCount: number }> {
  const updatedCount = await markAllNotificationsReadForUser(userId)
  const unreadCount = 0

  const io = getChatIo()
  if (io) {
    io.to(`user:${userId}`).emit('notification:unread_count', { unreadCount })
  }

  return { updatedCount, unreadCount }
}

export async function markSenderMessageNotificationsAsRead(
  userId: string,
  senderId: string,
): Promise<{ updatedIds: string[]; unreadCount: number }> {
  const updatedIds = await markSenderMessageNotificationsReadForUser(userId, senderId)
  const unreadCount = await countUnreadNotificationsByUser(userId)

  if (updatedIds.length > 0) {
    const io = getChatIo()
    if (io) {
      io.to(`user:${userId}`).emit('notification:unread_count', { unreadCount })
      io.to(`user:${userId}`).emit('notification:marked_read', {
        notificationIds: updatedIds,
        unreadCount,
      })
    }
  }

  return { updatedIds, unreadCount }
}
