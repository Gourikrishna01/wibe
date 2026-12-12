import { getDbPool } from '../../config/db'
import {
  NotificationValidationError,
  type CreateNotificationInput,
  type NotificationRecord,
  type NotificationType,
} from './notification.types'

interface DbNotificationRow {
  id: string
  user_id: string
  sender_id: string | null
  type: NotificationType
  title: string
  message: string
  entity_id: string | null
  is_read: boolean
  created_at: Date | string
  sender_full_name: string | null
  sender_username: string | null
  sender_profile_image: string | null
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function getPgCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

function mapNotificationRow(row: DbNotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    senderId: row.sender_id,
    type: row.type,
    title: row.title,
    message: row.message,
    entityId: row.entity_id,
    isRead: row.is_read,
    createdAt: toIsoString(row.created_at),
    sender:
      row.sender_id && row.sender_full_name && row.sender_username
        ? {
            id: row.sender_id,
            fullName: row.sender_full_name,
            username: row.sender_username,
            profileImage: row.sender_profile_image,
          }
        : null,
  }
}

const NOTIFICATION_SELECT_SQL = `
  SELECT
    n.id,
    n.user_id,
    n.sender_id,
    n.type,
    n.title,
    n.message,
    n.entity_id,
    n.is_read,
    n.created_at,
    s.full_name AS sender_full_name,
    s.username AS sender_username,
    s.profile_image AS sender_profile_image
  FROM notifications n
  LEFT JOIN users s ON s.id = n.sender_id
`

export async function findNotificationByIdForUser(
  notificationId: string,
  userId: string,
): Promise<NotificationRecord | null> {
  const pool = getDbPool()
  const result = await pool.query<DbNotificationRow>(
    `${NOTIFICATION_SELECT_SQL}
     WHERE n.id = $1 AND n.user_id = $2
     LIMIT 1`,
    [notificationId, userId],
  )
  return result.rows[0] ? mapNotificationRow(result.rows[0]) : null
}

export async function insertNotificationRecord(
  input: CreateNotificationInput,
): Promise<NotificationRecord | null> {
  const pool = getDbPool()
  const entityId = input.entityId ?? null

  try {
    const result = await pool.query<{ id: string }>(
      `INSERT INTO notifications (user_id, sender_id, type, title, message, entity_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, type, entity_id) WHERE entity_id IS NOT NULL DO NOTHING
       RETURNING id`,
      [
        input.userId,
        input.senderId,
        input.type,
        input.title,
        input.message,
        entityId,
      ],
    )

    const insertedId = result.rows[0]?.id
    if (!insertedId) {
      return null
    }

    return findNotificationByIdForUser(insertedId, input.userId)
  } catch (err) {
    if (getPgCode(err) === '22P02') {
      throw new NotificationValidationError('Invalid notification identifier format')
    }
    throw err
  }
}

export async function findNotificationsByUser(
  userId: string,
  limit = 50,
): Promise<NotificationRecord[]> {
  const pool = getDbPool()
  const result = await pool.query<DbNotificationRow>(
    `${NOTIFICATION_SELECT_SQL}
     WHERE n.user_id = $1
     ORDER BY n.created_at DESC
     LIMIT $2`,
    [userId, limit],
  )
  return result.rows.map(mapNotificationRow)
}

export async function countUnreadNotificationsByUser(
  userId: string,
): Promise<number> {
  const pool = getDbPool()
  const result = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
     FROM notifications
     WHERE user_id = $1 AND is_read = FALSE`,
    [userId],
  )
  return Number(result.rows[0]?.count ?? 0)
}

export async function markNotificationReadForUser(
  notificationId: string,
  userId: string,
): Promise<boolean> {
  const pool = getDbPool()
  const result = await pool.query<{ id: string }>(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [notificationId, userId],
  )
  return result.rows.length > 0
}

export async function markAllNotificationsReadForUser(
  userId: string,
): Promise<number> {
  const pool = getDbPool()
  const result = await pool.query<{ id: string }>(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE user_id = $1 AND is_read = FALSE
     RETURNING id`,
    [userId],
  )
  return result.rows.length
}

export async function markSenderMessageNotificationsReadForUser(
  userId: string,
  senderId: string,
): Promise<string[]> {
  const pool = getDbPool()
  const result = await pool.query<{ id: string }>(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE user_id = $1
       AND sender_id = $2
       AND type = 'new_message'
       AND is_read = FALSE
     RETURNING id`,
    [userId, senderId],
  )
  return result.rows.map((row) => row.id)
}
