import { HttpError } from '../../utils/httpError'

export type CallType = 'audio' | 'video'

export type CallStatus = 'ringing' | 'accepted' | 'rejected' | 'missed' | 'ended'

export interface CallParticipant {
  id: string
  fullName: string
  username: string
  profileImage: string | null
}

export interface CallRecord {
  id: string
  conversationId: string | null
  callerId: string
  receiverId: string
  callType: CallType
  status: CallStatus
  startedAt: string
  answeredAt: string | null
  endedAt: string | null
  durationSeconds: number
  receiverSeenAt: string | null
  createdAt: string
  caller: CallParticipant
  receiver: CallParticipant
}

export interface IceServerConfig {
  urls: string | string[]
  username?: string
  credential?: string
}

export class CallValidationError extends HttpError {
  constructor(message: string) {
    super(message, 400)
    this.name = 'CallValidationError'
  }
}

export class CallForbiddenError extends HttpError {
  constructor(message = 'You do not have access to this call') {
    super(message, 403)
    this.name = 'CallForbiddenError'
  }
}

export class CallNotFoundError extends HttpError {
  constructor(message = 'Call not found') {
    super(message, 404)
    this.name = 'CallNotFoundError'
  }
}

export class CallConflictError extends HttpError {
  constructor(message: string) {
    super(message, 409)
    this.name = 'CallConflictError'
  }
}
