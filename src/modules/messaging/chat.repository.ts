import { getDbPool } from '../../config/db'
import { isUserVisibleOnline } from './presenceRegistry'
import {
  ChatValidationError,
  type ChatMessage,
  type ConversationRecord,
  type ConversationSummary,
  type MessageType,
} from './chat.types'

interface DbConversationRow {
  id: string
  user_one_id: string
  user_two_id: string
  last_message_at: Date | string
  created_at: Date | string
}

interface DbMessageRow {
  id: string
  conversation_id: string
  sender_id: string
  receiver_id: string
  message: string
  message_type: MessageType
  is_read: boolean
  created_at: Date | string
}

interface DbConversationSummaryRow {
  id: string
  last_message_at: Date | string
  created_at: Date | string
  participant_id: string
  participant_full_name: string
  participant_username: string
  participant_profile_image: string | null
  participant_show_online: boolean | null
  unread_count: number
  last_msg_id: string | null
  last_msg_sender_id: string | null
  last_msg_receiver_id: string | null
  last_msg_text: string | null
  last_msg_type: MessageType | null
  last_msg_is_read: boolean | null
  last_msg_created_at: Date | string | null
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

function mapMessage(row: DbMessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    receiverId: row.receiver_id,
    message: row.message,
    messageType: row.message_type,
    isRead: row.is_read,
    createdAt: toIsoString(row.created_at),
  }
}

function mapConversationRecord(row: DbConversationRow): ConversationRecord {
  return {
    id: row.id,
    userOneId: row.user_one_id,
    userTwoId: row.user_two_id,
    lastMessageAt: toIsoString(row.last_message_at),
    createdAt: toIsoString(row.created_at),
  }
}

function mapConversationSummary(row: DbConversationSummaryRow): ConversationSummary {
  const lastMessage: ChatMessage | null = row.last_msg_id
    ? {
        id: row.last_msg_id,
        conversationId: row.id,
        senderId: row.last_msg_sender_id ?? '',
        receiverId: row.last_msg_receiver_id ?? '',
        message: row.last_msg_text ?? '',
        messageType: row.last_msg_type ?? 'text',
        isRead: Boolean(row.last_msg_is_read),
        createdAt: toIsoString(row.last_msg_created_at ?? row.last_message_at),
      }
    : null

  return {
    id: row.id,
    participant: {
      id: row.participant_id,
      fullName: row.participant_full_name,
      username: row.participant_username,
      profileImage: row.participant_profile_image,
      isOnline: isUserVisibleOnline(
        row.participant_id,
        row.participant_show_online ?? true,
      ),
    },
    lastMessage,
    unreadCount: Number(row.unread_count ?? 0),
    lastMessageAt: toIsoString(row.last_message_at),
    createdAt: toIsoString(row.created_at),
  }
}

const CONVERSATION_SUMMARY_SELECT = `
  SELECT
    c.id,
    c.last_message_at,
    c.created_at,
    other_user.id AS participant_id,
    other_user.full_name AS participant_full_name,
    other_user.username AS participant_username,
    other_user.profile_image AS participant_profile_image,
    COALESCE(other_settings.show_online_status, TRUE) AS participant_show_online,
    COALESCE(uc.unread_count, 0)::int AS unread_count,
    lm.id AS last_msg_id,
    lm.sender_id AS last_msg_sender_id,
    lm.receiver_id AS last_msg_receiver_id,
    lm.message AS last_msg_text,
    lm.message_type AS last_msg_type,
    lm.is_read AS last_msg_is_read,
    lm.created_at AS last_msg_created_at
  FROM conversations c
  JOIN users other_user
    ON other_user.id = CASE
      WHEN c.user_one_id = $1 THEN c.user_two_id
      ELSE c.user_one_id
    END
  LEFT JOIN user_settings other_settings
    ON other_settings.user_id = other_user.id
  LEFT JOIN LATERAL (
    SELECT m.id, m.sender_id, m.receiver_id, m.message, m.message_type, m.is_read, m.created_at
    FROM messages m
    WHERE m.conversation_id = c.id
    ORDER BY m.created_at DESC
    LIMIT 1
  ) lm ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS unread_count
    FROM messages m
    WHERE m.conversation_id = c.id
      AND m.receiver_id = $1
      AND m.is_read = FALSE
  ) uc ON TRUE
`

export async function findConversationByParticipants(
  userAId: string,
  userBId: string,
): Promise<ConversationRecord | null> {
  const pool = getDbPool()
  const [userOneId, userTwoId] =
    userAId.toLowerCase() < userBId.toLowerCase()
      ? [userAId, userBId]
      : [userBId, userAId]

  const result = await pool.query<DbConversationRow>(
    `SELECT id, user_one_id, user_two_id, last_message_at, created_at
     FROM conversations
     WHERE user_one_id = $1 AND user_two_id = $2
     LIMIT 1`,
    [userOneId, userTwoId],
  )
  return result.rows[0] ? mapConversationRecord(result.rows[0]) : null
}

export async function findOrCreateConversationRecord(
  userAId: string,
  userBId: string,
): Promise<ConversationRecord> {
  const pool = getDbPool()
  const [userOneId, userTwoId] =
    userAId.toLowerCase() < userBId.toLowerCase()
      ? [userAId, userBId]
      : [userBId, userAId]

  try {
    const inserted = await pool.query<DbConversationRow>(
      `INSERT INTO conversations (user_one_id, user_two_id)
       VALUES ($1, $2)
       ON CONFLICT (user_one_id, user_two_id) DO NOTHING
       RETURNING id, user_one_id, user_two_id, last_message_at, created_at`,
      [userOneId, userTwoId],
    )

    if (inserted.rows[0]) {
      return mapConversationRecord(inserted.rows[0])
    }

    const existing = await pool.query<DbConversationRow>(
      `SELECT id, user_one_id, user_two_id, last_message_at, created_at
       FROM conversations
       WHERE user_one_id = $1 AND user_two_id = $2
       LIMIT 1`,
      [userOneId, userTwoId],
    )

    return mapConversationRecord(existing.rows[0])
  } catch (err) {
    if (getPgCode(err) === '22P02') {
      throw new ChatValidationError('Invalid participant id format')
    }
    throw err
  }
}

export async function findConversationRecordById(
  conversationId: string,
): Promise<ConversationRecord | null> {
  const pool = getDbPool()

  try {
    const result = await pool.query<DbConversationRow>(
      `SELECT id, user_one_id, user_two_id, last_message_at, created_at
       FROM conversations
       WHERE id = $1
       LIMIT 1`,
      [conversationId],
    )

    return result.rows[0] ? mapConversationRecord(result.rows[0]) : null
  } catch (err) {
    if (getPgCode(err) === '22P02') {
      throw new ChatValidationError('Invalid conversation id format')
    }
    throw err
  }
}

export async function findUserConversations(
  viewerUserId: string,
): Promise<ConversationSummary[]> {
  const pool = getDbPool()
  const result = await pool.query<DbConversationSummaryRow>(
    `${CONVERSATION_SUMMARY_SELECT}
     WHERE c.user_one_id = $1 OR c.user_two_id = $1
     ORDER BY c.last_message_at DESC, c.created_at DESC`,
    [viewerUserId],
  )

  return result.rows.map(mapConversationSummary)
}

export async function findConversationSummaryById(
  conversationId: string,
  viewerUserId: string,
): Promise<ConversationSummary | null> {
  const pool = getDbPool()
  const result = await pool.query<DbConversationSummaryRow>(
    `${CONVERSATION_SUMMARY_SELECT}
     WHERE c.id = $2
       AND (c.user_one_id = $1 OR c.user_two_id = $1)
     LIMIT 1`,
    [viewerUserId, conversationId],
  )

  return result.rows[0] ? mapConversationSummary(result.rows[0]) : null
}

export async function findMessagesByConversationId(
  conversationId: string,
  limit = 100,
): Promise<ChatMessage[]> {
  const pool = getDbPool()
  const result = await pool.query<DbMessageRow>(
    `SELECT id, conversation_id, sender_id, receiver_id, message, message_type, is_read, created_at
     FROM (
       SELECT id, conversation_id, sender_id, receiver_id, message, message_type, is_read, created_at
       FROM messages
       WHERE conversation_id = $1
       ORDER BY created_at DESC
       LIMIT $2
     ) recent
     ORDER BY created_at ASC`,
    [conversationId, limit],
  )

  return result.rows.map(mapMessage)
}

export async function insertMessageRecord(
  conversationId: string,
  senderId: string,
  receiverId: string,
  message: string,
  messageType: MessageType,
): Promise<ChatMessage> {
  const pool = getDbPool()
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    const inserted = await client.query<DbMessageRow>(
      `INSERT INTO messages (conversation_id, sender_id, receiver_id, message, message_type)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, conversation_id, sender_id, receiver_id, message, message_type, is_read, created_at`,
      [conversationId, senderId, receiverId, message, messageType],
    )

    const savedRow = inserted.rows[0]
    await client.query(
      `UPDATE conversations
       SET last_message_at = $2, updated_at = NOW()
       WHERE id = $1`,
      [conversationId, savedRow.created_at],
    )

    await client.query('COMMIT')
    return mapMessage(savedRow)
  } catch (err) {
    await client.query('ROLLBACK')
    if (getPgCode(err) === '23514') {
      throw new ChatValidationError('Invalid message content')
    }
    throw err
  } finally {
    client.release()
  }
}

export async function markConversationMessagesRead(
  conversationId: string,
  receiverId: string,
): Promise<string[]> {
  const pool = getDbPool()
  const result = await pool.query<{ id: string }>(
    `UPDATE messages
     SET is_read = TRUE
     WHERE conversation_id = $1
       AND receiver_id = $2
       AND is_read = FALSE
     RETURNING id`,
    [conversationId, receiverId],
  )

  return result.rows.map((row) => row.id)
}

export async function countUnreadMessagesForUser(userId: string): Promise<number> {
  const pool = getDbPool()
  const result = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
     FROM messages
     WHERE receiver_id = $1
       AND is_read = FALSE`,
    [userId],
  )
  return Number(result.rows[0]?.count ?? 0)
}
