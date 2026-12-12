import { getDbPool } from '../../config/db'
import {
  CallValidationError,
  type CallRecord,
  type CallStatus,
  type CallType,
} from './call.types'

interface DbCallRow {
  id: string
  conversation_id: string | null
  caller_id: string
  receiver_id: string
  call_type: CallType
  status: CallStatus
  started_at: Date | string
  answered_at: Date | string | null
  ended_at: Date | string | null
  duration_seconds: number
  receiver_seen_at: Date | string | null
  created_at: Date | string
  caller_full_name: string
  caller_username: string
  caller_profile_image: string | null
  receiver_full_name: string
  receiver_username: string
  receiver_profile_image: string | null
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

function mapCallRow(row: DbCallRow): CallRecord {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    callerId: row.caller_id,
    receiverId: row.receiver_id,
    callType: row.call_type,
    status: row.status,
    startedAt: toIsoString(row.started_at),
    answeredAt: row.answered_at ? toIsoString(row.answered_at) : null,
    endedAt: row.ended_at ? toIsoString(row.ended_at) : null,
    durationSeconds: Number(row.duration_seconds ?? 0),
    receiverSeenAt: row.receiver_seen_at ? toIsoString(row.receiver_seen_at) : null,
    createdAt: toIsoString(row.created_at),
    caller: {
      id: row.caller_id,
      fullName: row.caller_full_name,
      username: row.caller_username,
      profileImage: row.caller_profile_image,
    },
    receiver: {
      id: row.receiver_id,
      fullName: row.receiver_full_name,
      username: row.receiver_username,
      profileImage: row.receiver_profile_image,
    },
  }
}

const CALL_SELECT_SQL = `
  SELECT
    cl.id,
    cl.conversation_id,
    cl.caller_id,
    cl.receiver_id,
    cl.call_type,
    cl.status,
    cl.started_at,
    cl.answered_at,
    cl.ended_at,
    cl.duration_seconds,
    cl.receiver_seen_at,
    cl.created_at,
    caller_u.full_name AS caller_full_name,
    caller_u.username AS caller_username,
    caller_u.profile_image AS caller_profile_image,
    receiver_u.full_name AS receiver_full_name,
    receiver_u.username AS receiver_username,
    receiver_u.profile_image AS receiver_profile_image
  FROM calls cl
  JOIN users caller_u ON caller_u.id = cl.caller_id
  JOIN users receiver_u ON receiver_u.id = cl.receiver_id
`

export async function findCallById(callId: string): Promise<CallRecord | null> {
  const pool = getDbPool()

  try {
    const result = await pool.query<DbCallRow>(
      `${CALL_SELECT_SQL}
       WHERE cl.id = $1
       LIMIT 1`,
      [callId],
    )
    return result.rows[0] ? mapCallRow(result.rows[0]) : null
  } catch (err) {
    if (getPgCode(err) === '22P02') {
      throw new CallValidationError('Invalid call id format')
    }
    throw err
  }
}

export async function createCallRecord(input: {
  conversationId: string | null
  callerId: string
  receiverId: string
  callType: CallType
}): Promise<CallRecord> {
  const pool = getDbPool()

  try {
    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO calls (conversation_id, caller_id, receiver_id, call_type, status)
       VALUES ($1, $2, $3, $4, 'ringing')
       RETURNING id`,
      [input.conversationId, input.callerId, input.receiverId, input.callType],
    )

    const created = await findCallById(inserted.rows[0].id)
    if (!created) {
      throw new Error('Failed to retrieve created call record')
    }
    return created
  } catch (err) {
    if (getPgCode(err) === '22P02') {
      throw new CallValidationError('Invalid call parameters')
    }
    throw err
  }
}

export async function findActiveCallForUser(
  userId: string,
): Promise<CallRecord | null> {
  const pool = getDbPool()
  const result = await pool.query<DbCallRow>(
    `${CALL_SELECT_SQL}
     WHERE (cl.caller_id = $1 OR cl.receiver_id = $1)
       AND cl.status IN ('ringing', 'accepted')
     ORDER BY cl.created_at DESC
     LIMIT 1`,
    [userId],
  )

  return result.rows[0] ? mapCallRow(result.rows[0]) : null
}

export async function transitionCallStatus(
  callId: string,
  nextStatus: 'accepted' | 'rejected' | 'missed' | 'ended',
): Promise<CallRecord | null> {
  const pool = getDbPool()
  let updatedId: string | undefined

  if (nextStatus === 'accepted') {
    const res = await pool.query<{ id: string }>(
      `UPDATE calls
       SET status = 'accepted',
           answered_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND status = 'ringing'
       RETURNING id`,
      [callId],
    )
    updatedId = res.rows[0]?.id
  } else if (nextStatus === 'rejected' || nextStatus === 'missed') {
    const res = await pool.query<{ id: string }>(
      `UPDATE calls
       SET status = $2,
           ended_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND status = 'ringing'
       RETURNING id`,
      [callId, nextStatus],
    )
    updatedId = res.rows[0]?.id
  } else {
    const res = await pool.query<{ id: string }>(
      `UPDATE calls
       SET status = 'ended',
           ended_at = NOW(),
           duration_seconds = CASE
             WHEN answered_at IS NOT NULL
             THEN GREATEST(0, EXTRACT(EPOCH FROM (NOW() - answered_at))::int)
             ELSE 0
           END,
           updated_at = NOW()
       WHERE id = $1 AND status IN ('ringing', 'accepted')
       RETURNING id`,
      [callId],
    )
    updatedId = res.rows[0]?.id
  }

  if (!updatedId) {
    return null
  }

  return findCallById(updatedId)
}

export async function findUserCallHistory(
  userId: string,
  limit = 50,
): Promise<CallRecord[]> {
  const pool = getDbPool()
  const result = await pool.query<DbCallRow>(
    `${CALL_SELECT_SQL}
     WHERE cl.caller_id = $1 OR cl.receiver_id = $1
     ORDER BY cl.created_at DESC
     LIMIT $2`,
    [userId, limit],
  )

  return result.rows.map(mapCallRow)
}

export async function countUnseenMissedCallsForUser(
  userId: string,
): Promise<number> {
  const pool = getDbPool()
  const result = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
     FROM calls
     WHERE receiver_id = $1
       AND status = 'missed'
       AND receiver_seen_at IS NULL`,
    [userId],
  )
  return Number(result.rows[0]?.count ?? 0)
}

export async function markMissedCallsSeenForUser(
  userId: string,
): Promise<string[]> {
  const pool = getDbPool()
  const result = await pool.query<{ id: string }>(
    `UPDATE calls
     SET receiver_seen_at = NOW(),
         updated_at = NOW()
     WHERE receiver_id = $1
       AND status = 'missed'
       AND receiver_seen_at IS NULL
     RETURNING id`,
    [userId],
  )
  return result.rows.map((row) => row.id)
}
