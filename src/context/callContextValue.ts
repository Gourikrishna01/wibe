import { createContext } from 'react'
import type { CallRecord, CallType } from '../types/calls'

export type CallUiState =
  | 'idle'
  | 'ringing-outgoing'
  | 'incoming'
  | 'connecting'
  | 'active'

export interface StartCallInput {
  receiverId: string
  conversationId?: string | null
  callType: CallType
  peerName: string
}

export interface CallContextValue {
  callUiState: CallUiState
  activeCall: CallRecord | null
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  isMuted: boolean
  isCameraOff: boolean
  durationSeconds: number
  callError: string | null
  missedCallNotice: CallRecord | null
  startCall: (input: StartCallInput) => Promise<void>
  acceptIncomingCall: () => Promise<void>
  rejectIncomingCall: () => void
  endCurrentCall: () => void
  toggleMute: () => void
  toggleCamera: () => void
  dismissCallError: () => void
  dismissMissedNotice: () => void
}

export const CallContext = createContext<CallContextValue | undefined>(undefined)
