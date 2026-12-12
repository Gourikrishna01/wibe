import type { Server, Socket } from 'socket.io'
import { HttpError } from '../../utils/httpError'
import { createAndEmitNotification } from '../notifications/notification.service'
import { findActiveCallForUser } from './call.repository'
import {
  acceptCall,
  assertActiveCallParticipant,
  endCall,
  initiateCall,
  markCallMissed,
  rejectCall,
} from './call.service'
import type { CallRecord, CallType } from './call.types'

type AckCallback = (payload: Record<string, unknown>) => void

const RING_TIMEOUT_MS = 35_000
const ringTimers = new Map<string, NodeJS.Timeout>()

function clearRingTimer(callId: string): void {
  const existing = ringTimers.get(callId)
  if (existing) {
    clearTimeout(existing)
    ringTimers.delete(callId)
  }
}

function toSafeCallError(err: unknown): string {
  if (err instanceof HttpError) {
    return err.message
  }
  return 'Unable to process call signaling request'
}

function isUserOnline(io: Server, userId: string): boolean {
  const room = io.sockets.adapter.rooms.get(`user:${userId}`)
  return Boolean(room && room.size > 0)
}

async function notifyIncomingCall(call: CallRecord): Promise<void> {
  try {
    await createAndEmitNotification({
      userId: call.receiverId,
      senderId: call.callerId,
      type: 'incoming_call',
      title: `Incoming ${call.callType} call`,
      message: `${call.caller.fullName} is calling you`,
      entityId: call.id,
    })
  } catch {
    // Non-fatal notification error
  }
}

async function notifyMissedCall(call: CallRecord): Promise<void> {
  try {
    const label = call.callType === 'video' ? 'video' : 'audio'
    await createAndEmitNotification({
      userId: call.receiverId,
      senderId: call.callerId,
      type: 'missed_call',
      title: `Missed ${label} call`,
      message: `You missed ${label === 'audio' ? 'an' : 'a'} ${label} call from ${call.caller.fullName}`,
      entityId: call.id,
    })
  } catch {
    // Non-fatal notification error
  }
}

export function registerCallSocketHandlers(
  io: Server,
  socket: Socket,
  userId: string,
): void {
  socket.on(
    'call:initiate',
    async (
      payload:
        | {
            receiverId?: string
            conversationId?: string | null
            callType?: CallType
          }
        | undefined,
      ack?: AckCallback,
    ) => {
      try {
        const call = await initiateCall(userId, {
          receiverId: payload?.receiverId ?? '',
          conversationId: payload?.conversationId ?? null,
          callType: payload?.callType ?? 'audio',
        })

        // If recipient has no connected Socket.IO sessions, immediately mark missed
        if (!isUserOnline(io, call.receiverId)) {
          const missedCall = (await markCallMissed(userId, call.id)) ?? call
          await notifyMissedCall(missedCall)
          ack?.({
            status: 'error',
            message: `${call.receiver.fullName} is currently offline`,
            call: missedCall,
          })
          return
        }

        // Send incoming call notification ONLY to the intended recipient
        io.to(`user:${call.receiverId}`).emit('call:incoming', { call })
        void notifyIncomingCall(call)

        // Auto-mark as missed if unanswered after RING_TIMEOUT_MS
        const timer = setTimeout(async () => {
          ringTimers.delete(call.id)
          try {
            const missed = await markCallMissed(userId, call.id)
            if (missed) {
              await notifyMissedCall(missed)
              io.to(`user:${missed.callerId}`)
                .to(`user:${missed.receiverId}`)
                .emit('call:missed', { call: missed })
            }
          } catch {
            // Ignore timeout cleanup failures
          }
        }, RING_TIMEOUT_MS)

        ringTimers.set(call.id, timer)
        ack?.({ status: 'ok', call })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  socket.on(
    'call:accept',
    async (payload: { callId?: string } | undefined, ack?: AckCallback) => {
      try {
        const callId = payload?.callId ?? ''
        const call = await acceptCall(userId, callId)
        clearRingTimer(call.id)

        io.to(`user:${call.callerId}`).emit('call:accepted', { call })
        ack?.({ status: 'ok', call })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  socket.on(
    'call:reject',
    async (payload: { callId?: string } | undefined, ack?: AckCallback) => {
      try {
        const callId = payload?.callId ?? ''
        const call = await rejectCall(userId, callId)
        clearRingTimer(call.id)

        io.to(`user:${call.callerId}`).emit('call:rejected', { call })
        ack?.({ status: 'ok', call })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  socket.on(
    'call:missed',
    async (payload: { callId?: string } | undefined, ack?: AckCallback) => {
      try {
        const callId = payload?.callId ?? ''
        clearRingTimer(callId)
        const missed = await markCallMissed(userId, callId)
        if (missed) {
          await notifyMissedCall(missed)
          io.to(`user:${missed.callerId}`)
            .to(`user:${missed.receiverId}`)
            .emit('call:missed', { call: missed })
        }
        ack?.({ status: 'ok', call: missed })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  socket.on(
    'call:end',
    async (payload: { callId?: string } | undefined, ack?: AckCallback) => {
      try {
        const callId = payload?.callId ?? ''
        clearRingTimer(callId)
        const call = await endCall(userId, callId)
        const otherUserId =
          call.callerId === userId ? call.receiverId : call.callerId

        const eventName = call.status === 'missed' ? 'call:missed' : 'call:ended'
        if (call.status === 'missed') {
          await notifyMissedCall(call)
        }
        io.to(`user:${otherUserId}`).to(`user:${userId}`).emit(eventName, {
          call,
          endedBy: userId,
        })

        ack?.({ status: 'ok', call })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  // WebRTC SDP Offer -> forwarded ONLY to intended peer
  socket.on(
    'webrtc:offer',
    async (
      payload: { callId?: string; sdp?: unknown } | undefined,
      ack?: AckCallback,
    ) => {
      try {
        if (!payload?.sdp || typeof payload.sdp !== 'object') {
          throw new HttpError('Invalid SDP offer payload', 400)
        }
        const { call, otherUserId } = await assertActiveCallParticipant(
          userId,
          payload.callId ?? '',
        )

        io.to(`user:${otherUserId}`).emit('webrtc:offer', {
          callId: call.id,
          fromUserId: userId,
          sdp: payload.sdp,
        })
        ack?.({ status: 'ok' })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  // WebRTC SDP Answer -> forwarded ONLY to intended peer
  socket.on(
    'webrtc:answer',
    async (
      payload: { callId?: string; sdp?: unknown } | undefined,
      ack?: AckCallback,
    ) => {
      try {
        if (!payload?.sdp || typeof payload.sdp !== 'object') {
          throw new HttpError('Invalid SDP answer payload', 400)
        }
        const { call, otherUserId } = await assertActiveCallParticipant(
          userId,
          payload.callId ?? '',
        )

        io.to(`user:${otherUserId}`).emit('webrtc:answer', {
          callId: call.id,
          fromUserId: userId,
          sdp: payload.sdp,
        })
        ack?.({ status: 'ok' })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  // WebRTC ICE Candidate -> forwarded ONLY to intended peer
  socket.on(
    'webrtc:ice-candidate',
    async (
      payload: { callId?: string; candidate?: unknown } | undefined,
      ack?: AckCallback,
    ) => {
      try {
        if (!payload?.candidate || typeof payload.candidate !== 'object') {
          throw new HttpError('Invalid ICE candidate payload', 400)
        }
        const { call, otherUserId } = await assertActiveCallParticipant(
          userId,
          payload.callId ?? '',
        )

        io.to(`user:${otherUserId}`).emit('webrtc:ice-candidate', {
          callId: call.id,
          fromUserId: userId,
          candidate: payload.candidate,
        })
        ack?.({ status: 'ok' })
      } catch (err) {
        ack?.({ status: 'error', message: toSafeCallError(err) })
      }
    },
  )

  socket.on('disconnect', async () => {
    // Only end/miss active call if the user has no remaining connected tabs/sockets
    if (isUserOnline(io, userId)) {
      return
    }

    try {
      const activeCall = await findActiveCallForUser(userId)
      if (!activeCall) {
        return
      }

      clearRingTimer(activeCall.id)
      const finalized = await endCall(userId, activeCall.id)
      const otherUserId =
        finalized.callerId === userId ? finalized.receiverId : finalized.callerId
      const eventName = finalized.status === 'missed' ? 'call:missed' : 'call:ended'
      if (finalized.status === 'missed') {
        await notifyMissedCall(finalized)
      }

      io.to(`user:${otherUserId}`).emit(eventName, {
        call: finalized,
        endedBy: userId,
        reason: 'disconnected',
      })
    } catch {
      // Ignore disconnect cleanup errors
    }
  })
}
