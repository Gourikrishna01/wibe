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
  receiverSeenAt?: string | null
  createdAt: string
  caller: CallParticipant
  receiver: CallParticipant
}

export interface CallHistoryResponse {
  status: 'ok'
  calls: CallRecord[]
}

export interface MissedCallCountResponse {
  status: 'ok'
  unreadCount: number
}

export interface MarkMissedCallsReadResponse {
  status: 'ok'
  updatedIds: string[]
  unreadCount: number
}

export interface IceServersResponse {
  status: 'ok'
  iceServers: RTCIceServer[]
}
