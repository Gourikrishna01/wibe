import { getDbPool } from '../../config/db'
import {
  SettingsConflictError,
  SettingsValidationError,
  type BlockedUserItem,
  type NotificationSettingsInfo,
  type PrivacySettingsInfo,
  type WhoCanMessage,
} from './settings.types'

interface DbSettingsRow {
  show_online_status: boolean
  who_can_message: WhoCanMessage
  message_notifications: boolean
  incoming_call_notifications: boolean
  missed_call_notifications: boolean
}

interface DbBlockedUserRow {
  id: string
  full_name: string
  username: string
  profile_image: string | null
  blocked_at: Date | string
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function getPgDetails(err: unknown): { code?: string; constraint?: string } {
  if (typeof err !== 'object' || err === null) {
    return {}
  }
  const rec = err as { code?: unknown; constraint?: unknown }
  return {
    code: typeof rec.code === 'string' ? rec.code : undefined,
    constraint: typeof rec.constraint === 'string' ? rec.constraint : undefined,
  }
}

export async function ensureAndGetRawSettings(userId: string): Promise<{
  privacy: Omit<PrivacySettingsInfo, 'blockedUsers'>
  notifications: NotificationSettingsInfo
}> {
  const pool = getDbPool()

  await pool.query(
    `INSERT INTO user_settings (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  )

  const result = await pool.query<DbSettingsRow>(
    `SELECT
       show_online_status,
       who_can_message,
       message_notifications,
       incoming_call_notifications,
       missed_call_notifications
     FROM user_settings
     WHERE user_id = $1
     LIMIT 1`,
    [userId],
  )

  const row = result.rows[0]
  return {
    privacy: {
      showOnlineStatus: row?.show_online_status ?? true,
      whoCanMessage: row?.who_can_message ?? 'everyone',
    },
    notifications: {
      messageNotifications: row?.message_notifications ?? true,
      incomingCallNotifications: row?.incoming_call_notifications ?? true,
      missedCallNotifications: row?.missed_call_notifications ?? true,
    },
  }
}

export async function findBlockedUsers(blockerId: string): Promise<BlockedUserItem[]> {
  const pool = getDbPool()
  const result = await pool.query<DbBlockedUserRow>(
    `SELECT u.id, u.full_name, u.username, u.profile_image, b.created_at AS blocked_at
     FROM blocked_users b
     JOIN users u ON u.id = b.blocked_id
     WHERE b.blocker_id = $1
     ORDER BY b.created_at DESC`,
    [blockerId],
  )

  return result.rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    username: row.username,
    profileImage: row.profile_image,
    blockedAt: toIso(row.blocked_at),
  }))
}

export async function isBlockedBetween(
  userAId: string,
  userBId: string,
): Promise<boolean> {
  const pool = getDbPool()
  const result = await pool.query<{ is_blocked: boolean }>(
    `SELECT EXISTS (
       SELECT 1
       FROM blocked_users
       WHERE (blocker_id = $1 AND blocked_id = $2)
          OR (blocker_id = $2 AND blocked_id = $1)
     ) AS is_blocked`,
    [userAId, userBId],
  )
  return Boolean(result.rows[0]?.is_blocked)
}

export async function blockUserRecord(
  blockerId: string,
  blockedId: string,
): Promise<void> {
  const pool = getDbPool()
  await pool.query(
    `INSERT INTO blocked_users (blocker_id, blocked_id)
     VALUES ($1, $2)
     ON CONFLICT (blocker_id, blocked_id) DO NOTHING`,
    [blockerId, blockedId],
  )
}

export async function unblockUserRecord(
  blockerId: string,
  blockedId: string,
): Promise<boolean> {
  const pool = getDbPool()
  const result = await pool.query<{ blocked_id: string }>(
    `DELETE FROM blocked_users
     WHERE blocker_id = $1 AND blocked_id = $2
     RETURNING blocked_id`,
    [blockerId, blockedId],
  )
  return result.rows.length > 0
}

export async function replaceBlockedUsersRecord(
  blockerId: string,
  blockedIds: string[],
): Promise<void> {
  const pool = getDbPool()
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await client.query('DELETE FROM blocked_users WHERE blocker_id = $1', [blockerId])

    for (const targetId of blockedIds) {
      await client.query(
        `INSERT INTO blocked_users (blocker_id, blocked_id)
         VALUES ($1, $2)
         ON CONFLICT (blocker_id, blocked_id) DO NOTHING`,
        [blockerId, targetId],
      )
    }
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    const { code } = getPgDetails(err)
    if (code === '23503' || code === '22P02' || code === '23514') {
      throw new SettingsValidationError('Invalid blocked user id in list')
    }
    throw err
  } finally {
    client.release()
  }
}

export async function updateAccountRecord(
  userId: string,
  input: { fullName: string; username: string; email: string },
): Promise<void> {
  const pool = getDbPool()

  try {
    await pool.query(
      `UPDATE users
       SET full_name = $1,
           username = $2,
           email = $3
       WHERE id = $4`,
      [input.fullName, input.username, input.email, userId],
    )
  } catch (err) {
    const { code, constraint } = getPgDetails(err)
    if (code === '23505') {
      if (constraint?.includes('email')) {
        throw new SettingsConflictError('Email is already registered')
      }
      if (constraint?.includes('username')) {
        throw new SettingsConflictError('Username is already taken')
      }
      throw new SettingsConflictError('Account identifier already exists')
    }
    if (code === '23514') {
      throw new SettingsValidationError('Account values violate database constraints')
    }
    throw err
  }
}

export async function updatePrivacySettingsRecord(
  userId: string,
  input: { showOnlineStatus: boolean; whoCanMessage: WhoCanMessage },
): Promise<void> {
  const pool = getDbPool()
  await pool.query(
    `INSERT INTO user_settings (user_id, show_online_status, who_can_message)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE
     SET show_online_status = EXCLUDED.show_online_status,
         who_can_message = EXCLUDED.who_can_message,
         updated_at = NOW()`,
    [userId, input.showOnlineStatus, input.whoCanMessage],
  )
}

export async function updateNotificationSettingsRecord(
  userId: string,
  input: NotificationSettingsInfo,
): Promise<void> {
  const pool = getDbPool()
  await pool.query(
    `INSERT INTO user_settings (
       user_id,
       message_notifications,
       incoming_call_notifications,
       missed_call_notifications
     )
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE
     SET message_notifications = EXCLUDED.message_notifications,
         incoming_call_notifications = EXCLUDED.incoming_call_notifications,
         missed_call_notifications = EXCLUDED.missed_call_notifications,
         updated_at = NOW()`,
    [
      userId,
      input.messageNotifications,
      input.incomingCallNotifications,
      input.missedCallNotifications,
    ],
  )
}

export async function findUserAuthDataById(
  userId: string,
): Promise<{ passwordHash: string; profileImage: string | null } | null> {
  const pool = getDbPool()
  const result = await pool.query<{
    password_hash: string
    profile_image: string | null
  }>(
    `SELECT password_hash, profile_image
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId],
  )

  const row = result.rows[0]
  if (!row) {
    return null
  }
  return {
    passwordHash: row.password_hash,
    profileImage: row.profile_image,
  }
}

export async function updateUserPasswordHash(
  userId: string,
  passwordHash: string,
): Promise<void> {
  const pool = getDbPool()
  await pool.query(
    `UPDATE users
     SET password_hash = $1
     WHERE id = $2`,
    [passwordHash, userId],
  )
}

export async function deleteUserAccountRecord(
  userId: string,
): Promise<{ profileImage: string | null } | null> {
  const pool = getDbPool()
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    const deleted = await client.query<{ profile_image: string | null }>(
      `DELETE FROM users
       WHERE id = $1
       RETURNING profile_image`,
      [userId],
    )
    await client.query('COMMIT')
    return deleted.rows[0]
      ? { profileImage: deleted.rows[0].profile_image }
      : null
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
