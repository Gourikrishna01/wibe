import crypto from 'node:crypto'
import { env } from '../../config/env'
import { assertConversationParticipant } from '../messaging/chat.service'
import { getChatIo } from '../messaging/presenceRegistry'
import { isBlockedBetween } from '../settings/settings.repository'
import { findPublicProfileById } from '../users/user.repository'
import {
  countUnseenMissedCallsForUser,
  createCallRecord,
  findActiveCallForUser,
  findCallById,
  findUserCallHistory,
  markMissedCallsSeenForUser,
  transitionCallStatus,
} from './call.repository'
import {
  CallConflictError,
  CallForbiddenError,
  CallNotFoundError,
  CallValidationError,
  type CallRecord,
  type CallType,
  type IceServerConfig,
} from './call.types'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function emitMissedCallCountUpdate(userId: string): Promise<number> {
  const unreadCount = await countUnseenMissedCallsForUser(userId)
  const io = getChatIo()
  if (io) {
    io.to(`user:${userId}`).emit('calls:missed_count', { unreadCount })
  }
  return unreadCount
}

function assertValidUuid(value: string, label: string): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new CallValidationError(`Invalid ${label} format`)
  }
  return value.trim()
}

export async function initiateCall(
  callerId: string,
  input: {
    receiverId: string
    conversationId?: string | null
    callType: CallType
  },
): Promise<CallRecord> {
  const receiverId = assertValidUuid(input.receiverId, 'receiver id')

  if (receiverId.toLowerCase() === callerId.toLowerCase()) {
    throw new CallValidationError('You cannot call yourself')
  }

  if (input.callType !== 'audio' && input.callType !== 'video') {
    throw new CallValidationError('callType must be either "audio" or "video"')
  }

  const receiver = await findPublicProfileById(receiverId)
  if (!receiver) {
    throw new CallNotFoundError('Recipient user not found')
  }

  const blocked = await isBlockedBetween(callerId, receiverId)
  if (blocked) {
    throw new CallForbiddenError('Cannot call this user due to privacy settings')
  }

  let verifiedConversationId: string | null = null
  if (input.conversationId) {
    const conv = await assertConversationParticipant(callerId, input.conversationId)
    if (conv.userOneId !== receiverId && conv.userTwoId !== receiverId) {
      throw new CallForbiddenError('Recipient does not belong to this conversation')
    }
    verifiedConversationId = conv.id
  }

  const callerActive = await findActiveCallForUser(callerId)
  if (callerActive) {
    if (callerActive.status === 'ringing' && callerActive.callerId === callerId) {
      await transitionCallStatus(callerActive.id, 'missed')
      await emitMissedCallCountUpdate(callerActive.receiverId)
    } else {
      throw new CallConflictError('You are already in an active call')
    }
  }

  const receiverActive = await findActiveCallForUser(receiverId)
  if (receiverActive) {
    throw new CallConflictError('User is currently busy on another call')
  }

  return createCallRecord({
    conversationId: verifiedConversationId,
    callerId,
    receiverId,
    callType: input.callType,
  })
}

export async function acceptCall(userId: string, rawCallId: string): Promise<CallRecord> {
  const callId = assertValidUuid(rawCallId, 'call id')
  const existing = await findCallById(callId)

  if (!existing) {
    throw new CallNotFoundError('Call not found')
  }

  if (existing.receiverId !== userId) {
    throw new CallForbiddenError('Only the intended recipient can accept this call')
  }

  if (existing.status !== 'ringing') {
    throw new CallConflictError(`Call is no longer ringing (status: ${existing.status})`)
  }

  const updated = await transitionCallStatus(callId, 'accepted')
  if (!updated) {
    throw new CallConflictError('Call could not be accepted')
  }

  return updated
}

export async function rejectCall(userId: string, rawCallId: string): Promise<CallRecord> {
  const callId = assertValidUuid(rawCallId, 'call id')
  const existing = await findCallById(callId)

  if (!existing) {
    throw new CallNotFoundError('Call not found')
  }

  if (existing.receiverId !== userId) {
    throw new CallForbiddenError('Only the intended recipient can reject this call')
  }

  if (existing.status !== 'ringing') {
    throw new CallConflictError(`Call is no longer ringing (status: ${existing.status})`)
  }

  const updated = await transitionCallStatus(callId, 'rejected')
  if (!updated) {
    throw new CallConflictError('Call could not be rejected')
  }

  return updated
}

export async function markCallMissed(
  userId: string,
  rawCallId: string,
): Promise<CallRecord | null> {
  const callId = assertValidUuid(rawCallId, 'call id')
  const existing = await findCallById(callId)

  if (!existing) {
    throw new CallNotFoundError('Call not found')
  }

  if (existing.callerId !== userId && existing.receiverId !== userId) {
    throw new CallForbiddenError('You do not have access to this call')
  }

  if (existing.status !== 'ringing') {
    return null
  }

  const updated = await transitionCallStatus(callId, 'missed')
  if (updated) {
    await emitMissedCallCountUpdate(updated.receiverId)
  }
  return updated
}

export async function endCall(userId: string, rawCallId: string): Promise<CallRecord> {
  const callId = assertValidUuid(rawCallId, 'call id')
  const existing = await findCallById(callId)

  if (!existing) {
    throw new CallNotFoundError('Call not found')
  }

  if (existing.callerId !== userId && existing.receiverId !== userId) {
    throw new CallForbiddenError('You do not have access to this call')
  }

  if (existing.status !== 'ringing' && existing.status !== 'accepted') {
    return existing
  }

  // If caller cancels before recipient answers, record as missed so recipient sees it
  const nextStatus = existing.status === 'ringing' ? 'missed' : 'ended'
  const updated = await transitionCallStatus(callId, nextStatus)
  if (updated && updated.status === 'missed') {
    await emitMissedCallCountUpdate(updated.receiverId)
  }
  return updated ?? existing
}

export async function assertActiveCallParticipant(
  userId: string,
  rawCallId: string,
): Promise<{ call: CallRecord; otherUserId: string }> {
  const callId = assertValidUuid(rawCallId, 'call id')
  const call = await findCallById(callId)

  if (!call) {
    throw new CallNotFoundError('Call not found')
  }

  if (call.callerId !== userId && call.receiverId !== userId) {
    throw new CallForbiddenError('You do not have access to this call')
  }

  if (call.status !== 'ringing' && call.status !== 'accepted') {
    throw new CallConflictError(`Call is already ${call.status}`)
  }

  const otherUserId = call.callerId === userId ? call.receiverId : call.callerId
  return { call, otherUserId }
}

export async function getUserCallHistory(
  userId: string,
  rawLimit?: number,
): Promise<CallRecord[]> {
  const limit =
    typeof rawLimit === 'number' && Number.isInteger(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 100)
      : 50
  return findUserCallHistory(userId, limit)
}

export async function getUnreadMissedCallCount(userId: string): Promise<number> {
  return countUnseenMissedCallsForUser(userId)
}

export async function markMissedCallsAsSeen(
  userId: string,
): Promise<{ updatedIds: string[]; unreadCount: number }> {
  const updatedIds = await markMissedCallsSeenForUser(userId)
  const unreadCount = await emitMissedCallCountUpdate(userId)
  return { updatedIds, unreadCount }
}

export function buildIceServersForUser(userId: string): IceServerConfig[] {
  const servers: IceServerConfig[] = []

  if (env.webrtc.stunUrls.length > 0) {
    servers.push({ urls: env.webrtc.stunUrls })
  }

  if (env.webrtc.turnUrls.length > 0) {
    if (env.webrtc.turnSharedSecret) {
      const expiresAt = Math.floor(Date.now() / 1000) + env.webrtc.turnTtlSeconds
      const username = `${expiresAt}:${userId}`
      const credential = crypto
        .createHmac('sha1', env.webrtc.turnSharedSecret)
        .update(username)
        .digest('base64')

      servers.push({
        urls: env.webrtc.turnUrls,
        username,
        credential,
      })
    } else if (env.webrtc.turnUsername && env.webrtc.turnCredential) {
      servers.push({
        urls: env.webrtc.turnUrls,
        username: env.webrtc.turnUsername,
        credential: env.webrtc.turnCredential,
      })
    } else {
      servers.push({ urls: env.webrtc.turnUrls })
    }
  }

  return servers
}
