import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '../hooks/useAuth'
import { useNotifications } from '../hooks/useNotifications'
import { useSocket } from '../hooks/useSocket'
import { fetchIceServers } from '../services/callsApi'
import type { CallRecord, CallType } from '../types/calls'
import {
  CallContext,
  type CallUiState,
  type StartCallInput,
} from './callContextValue'

const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
]

function getMediaErrorMessage(err: unknown, callType: CallType): string {
  const needsCam = callType === 'video'
  const deviceLabel = needsCam ? 'microphone and camera' : 'microphone'

  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return `Permission denied. Please allow ${deviceLabel} access in your browser.`
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return `No ${deviceLabel} device was found on this device.`
      case 'NotReadableError':
      case 'TrackStartError':
        return `Your ${deviceLabel} is currently in use by another application.`
      case 'OverconstrainedError':
        return 'Selected camera or microphone settings are not supported by your device.'
      default:
        return err.message || `Unable to access ${deviceLabel}.`
    }
  }

  if (err instanceof Error && err.message) {
    return err.message
  }

  return `Unable to access ${deviceLabel}.`
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { socket, isConnected } = useSocket()
  const { notifyError, notifyInfo } = useNotifications()

  const [callUiState, setCallUiState] = useState<CallUiState>('idle')
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [isMuted, setIsMuted] = useState(false)
  const [isCameraOff, setIsCameraOff] = useState(false)
  const [durationSeconds, setDurationSeconds] = useState(0)
  const [callError, setCallError] = useState<string | null>(null)
  const [missedCallNotice, setMissedCallNotice] = useState<CallRecord | null>(
    null,
  )

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const activeCallRef = useRef<CallRecord | null>(null)
  const callUiStateRef = useRef<CallUiState>('idle')
  const iceQueueRef = useRef<RTCIceCandidateInit[]>([])
  const disconnectTimerRef = useRef<number | null>(null)

  const syncCallState = useCallback(
    (nextState: CallUiState, nextCall: CallRecord | null) => {
      callUiStateRef.current = nextState
      activeCallRef.current = nextCall
      setCallUiState(nextState)
      setActiveCall(nextCall)
    },
    [],
  )

  const cleanupMediaAndPeer = useCallback(() => {
    if (disconnectTimerRef.current !== null) {
      window.clearTimeout(disconnectTimerRef.current)
      disconnectTimerRef.current = null
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop())
      localStreamRef.current = null
    }

    if (pcRef.current) {
      pcRef.current.ontrack = null
      pcRef.current.onicecandidate = null
      pcRef.current.onconnectionstatechange = null
      pcRef.current.close()
      pcRef.current = null
    }

    iceQueueRef.current = []
    setLocalStream(null)
    setRemoteStream(null)
    setIsMuted(false)
    setIsCameraOff(false)
  }, [])

  const resetToIdle = useCallback(() => {
    cleanupMediaAndPeer()
    setDurationSeconds(0)
    syncCallState('idle', null)
  }, [cleanupMediaAndPeer, syncCallState])

  const acquireLocalMedia = useCallback(
    async (callType: CallType): Promise<MediaStream> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          'Audio/video calling requires a secure browser context (HTTPS or localhost).',
        )
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video:
          callType === 'video'
            ? {
                facingMode: 'user',
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : false,
      })

      localStreamRef.current = stream
      setLocalStream(stream)
      setIsMuted(false)
      setIsCameraOff(false)
      return stream
    },
    [],
  )

  const flushIceQueue = useCallback(async (pc: RTCPeerConnection) => {
    while (iceQueueRef.current.length > 0) {
      const candidate = iceQueueRef.current.shift()
      if (!candidate) {
        continue
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate))
      } catch {
        // Ignore stale ICE candidates during teardown
      }
    }
  }, [])

  const createPeerConnection = useCallback(
    async (callId: string, stream: MediaStream): Promise<RTCPeerConnection> => {
      let iceServers = FALLBACK_ICE_SERVERS
      try {
        const fetched = await fetchIceServers()
        if (fetched.length > 0) {
          iceServers = fetched
        }
      } catch {
        // Fall back to public STUN if ICE endpoint is unreachable
      }

      const pc = new RTCPeerConnection({ iceServers })
      const inboundStream = new MediaStream()

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream)
      })

      pc.ontrack = (event) => {
        if (event.streams[0]) {
          event.streams[0].getTracks().forEach((track) => {
            if (!inboundStream.getTracks().some((t) => t.id === track.id)) {
              inboundStream.addTrack(track)
            }
          })
        } else {
          inboundStream.addTrack(event.track)
        }
        setRemoteStream(new MediaStream(inboundStream.getTracks()))
        if (callUiStateRef.current === 'connecting') {
          callUiStateRef.current = 'active'
          setCallUiState('active')
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('webrtc:ice-candidate', {
            callId,
            candidate: event.candidate.toJSON(),
          })
        }
      }

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState

        if (state === 'connected') {
          if (disconnectTimerRef.current !== null) {
            window.clearTimeout(disconnectTimerRef.current)
            disconnectTimerRef.current = null
          }
          if (callUiStateRef.current !== 'active') {
            callUiStateRef.current = 'active'
            setCallUiState('active')
          }
          return
        }

        if (state === 'failed') {
          const message = 'WebRTC connection failed. Please check your network.'
          setCallError(message)
          notifyError(message)
          if (activeCallRef.current && socket) {
            socket.emit('call:end', { callId: activeCallRef.current.id })
          }
          resetToIdle()
          return
        }

        if (state === 'disconnected') {
          if (disconnectTimerRef.current === null) {
            disconnectTimerRef.current = window.setTimeout(() => {
              disconnectTimerRef.current = null
              if (pcRef.current?.connectionState === 'disconnected') {
                const message = 'Call disconnected due to network loss.'
                setCallError(message)
                notifyError(message)
                if (activeCallRef.current && socket) {
                  socket.emit('call:end', { callId: activeCallRef.current.id })
                }
                resetToIdle()
              }
            }, 4000)
          }
        }
      }

      pcRef.current = pc
      return pc
    },
    [notifyError, resetToIdle, socket],
  )

  // Live duration timer while call is active
  useEffect(() => {
    if (callUiState !== 'active') {
      return
    }

    const timer = window.setInterval(() => {
      setDurationSeconds((prev) => prev + 1)
    }, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [callUiState])

  // Cleanup media on unmount
  useEffect(() => {
    return () => {
      cleanupMediaAndPeer()
    }
  }, [cleanupMediaAndPeer])

  // Register Socket.IO call signaling listeners
  useEffect(() => {
    if (!socket || !user?.id) {
      return
    }

    const handleIncoming = ({ call }: { call: CallRecord }) => {
      if (callUiStateRef.current !== 'idle') {
        socket.emit('call:reject', { callId: call.id })
        return
      }
      setCallError(null)
      setDurationSeconds(0)
      syncCallState('incoming', call)
    }

    const handleAccepted = async ({ call }: { call: CallRecord }) => {
      if (activeCallRef.current?.id !== call.id) {
        return
      }

      const stream = localStreamRef.current
      if (!stream) {
        setCallError('Local media stream unavailable.')
        socket.emit('call:end', { callId: call.id })
        resetToIdle()
        return
      }

      syncCallState('connecting', call)
      setDurationSeconds(0)

      try {
        const pc = await createPeerConnection(call.id, stream)
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)

        socket.emit('webrtc:offer', {
          callId: call.id,
          sdp: pc.localDescription?.toJSON() ?? offer,
        })
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to negotiate call connection.'
        setCallError(msg)
        notifyError(msg)
        socket.emit('call:end', { callId: call.id })
        resetToIdle()
      }
    }

    const handleRejected = ({ call }: { call: CallRecord }) => {
      if (activeCallRef.current?.id !== call.id) {
        return
      }
      notifyInfo(`${call.receiver.fullName} declined the call.`)
      resetToIdle()
    }

    const handleMissed = ({ call }: { call: CallRecord }) => {
      if (activeCallRef.current?.id !== call.id) {
        if (call.receiverId === user.id) {
          setMissedCallNotice(call)
        }
        return
      }

      if (call.receiverId === user.id) {
        setMissedCallNotice(call)
        notifyInfo(`Missed ${call.callType} call from ${call.caller.fullName}`)
      } else {
        notifyInfo(`${call.receiver.fullName} did not answer.`)
      }
      resetToIdle()
    }

    const handleEnded = ({
      call,
      endedBy,
    }: {
      call: CallRecord
      endedBy?: string
    }) => {
      if (activeCallRef.current?.id !== call.id) {
        return
      }
      if (endedBy && endedBy !== user.id) {
        const peerName =
          call.callerId === user.id ? call.receiver.fullName : call.caller.fullName
        notifyInfo(`Call ended by ${peerName}.`)
      }
      resetToIdle()
    }

    const handleOffer = async (payload: {
      callId: string
      sdp: RTCSessionDescriptionInit
    }) => {
      if (activeCallRef.current?.id !== payload.callId) {
        return
      }

      const pc = pcRef.current
      if (!pc) {
        return
      }

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp))
        await flushIceQueue(pc)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)

        socket.emit('webrtc:answer', {
          callId: payload.callId,
          sdp: pc.localDescription?.toJSON() ?? answer,
        })
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to answer WebRTC offer.'
        setCallError(msg)
        notifyError(msg)
        socket.emit('call:end', { callId: payload.callId })
        resetToIdle()
      }
    }

    const handleAnswer = async (payload: {
      callId: string
      sdp: RTCSessionDescriptionInit
    }) => {
      if (activeCallRef.current?.id !== payload.callId || !pcRef.current) {
        return
      }

      try {
        await pcRef.current.setRemoteDescription(
          new RTCSessionDescription(payload.sdp),
        )
        await flushIceQueue(pcRef.current)
      } catch {
        setCallError('Failed to apply remote WebRTC answer.')
      }
    }

    const handleIceCandidate = async (payload: {
      callId: string
      candidate: RTCIceCandidateInit
    }) => {
      if (activeCallRef.current?.id !== payload.callId) {
        return
      }

      const pc = pcRef.current
      if (!pc || !pc.remoteDescription) {
        iceQueueRef.current.push(payload.candidate)
        return
      }

      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate))
      } catch {
        // Ignore invalid/late ICE candidates
      }
    }

    socket.on('call:incoming', handleIncoming)
    socket.on('call:accepted', handleAccepted)
    socket.on('call:rejected', handleRejected)
    socket.on('call:missed', handleMissed)
    socket.on('call:ended', handleEnded)
    socket.on('webrtc:offer', handleOffer)
    socket.on('webrtc:answer', handleAnswer)
    socket.on('webrtc:ice-candidate', handleIceCandidate)

    return () => {
      socket.off('call:incoming', handleIncoming)
      socket.off('call:accepted', handleAccepted)
      socket.off('call:rejected', handleRejected)
      socket.off('call:missed', handleMissed)
      socket.off('call:ended', handleEnded)
      socket.off('webrtc:offer', handleOffer)
      socket.off('webrtc:answer', handleAnswer)
      socket.off('webrtc:ice-candidate', handleIceCandidate)
    }
  }, [
    socket,
    user?.id,
    createPeerConnection,
    flushIceQueue,
    notifyError,
    notifyInfo,
    resetToIdle,
    syncCallState,
  ])

  const startCall = useCallback(
    async (input: StartCallInput) => {
      if (callUiStateRef.current !== 'idle') {
        notifyError('Finish your current call before starting a new one.')
        return
      }

      if (!socket || !isConnected) {
        const msg = 'Realtime signaling is not connected. Please try again.'
        setCallError(msg)
        notifyError(msg)
        return
      }

      setCallError(null)
      setDurationSeconds(0)

      try {
        await acquireLocalMedia(input.callType)
      } catch (err) {
        const msg = getMediaErrorMessage(err, input.callType)
        setCallError(msg)
        notifyError(msg)
        return
      }

      socket
        .timeout(10000)
        .emit(
          'call:initiate',
          {
            receiverId: input.receiverId,
            conversationId: input.conversationId ?? null,
            callType: input.callType,
          },
          (
            err: Error | null,
            ack?: { status: 'ok' | 'error'; message?: string; call?: CallRecord },
          ) => {
            if (err) {
              const msg =
                'Call signaling timed out. Please check your connection and try again.'
              setCallError(msg)
              notifyError(msg)
              resetToIdle()
              return
            }

            if (ack?.status === 'ok' && ack.call) {
              syncCallState('ringing-outgoing', ack.call)
            } else {
              const msg = ack?.message ?? `Unable to call ${input.peerName}.`
              setCallError(msg)
              notifyError(msg)
              resetToIdle()
            }
          },
        )
    },
    [
      acquireLocalMedia,
      isConnected,
      notifyError,
      resetToIdle,
      socket,
      syncCallState,
    ],
  )

  const acceptIncomingCall = useCallback(async () => {
    const incoming = activeCallRef.current
    if (!incoming || callUiStateRef.current !== 'incoming' || !socket) {
      return
    }

    setCallError(null)
    let stream: MediaStream
    try {
      stream = await acquireLocalMedia(incoming.callType)
    } catch (err) {
      const msg = getMediaErrorMessage(err, incoming.callType)
      setCallError(msg)
      notifyError(msg)
      socket.emit('call:reject', { callId: incoming.id })
      resetToIdle()
      return
    }

    try {
      await createPeerConnection(incoming.id, stream)
    } catch {
      const msg = 'Unable to initialize WebRTC connection.'
      setCallError(msg)
      notifyError(msg)
      socket.emit('call:reject', { callId: incoming.id })
      resetToIdle()
      return
    }

    syncCallState('connecting', incoming)
    setDurationSeconds(0)

    socket
      .timeout(10000)
      .emit(
        'call:accept',
        { callId: incoming.id },
        (
          err: Error | null,
          ack?: { status: 'ok' | 'error'; message?: string; call?: CallRecord },
        ) => {
          if (err) {
            const msg = 'Accepting the call timed out. Please try again.'
            setCallError(msg)
            notifyError(msg)
            resetToIdle()
            return
          }

          if (ack?.status === 'ok' && ack.call) {
            syncCallState('connecting', ack.call)
          } else {
            const msg = ack?.message ?? 'Call could not be accepted.'
            setCallError(msg)
            notifyError(msg)
            resetToIdle()
          }
        },
      )
  }, [
    acquireLocalMedia,
    createPeerConnection,
    notifyError,
    resetToIdle,
    socket,
    syncCallState,
  ])

  const rejectIncomingCall = useCallback(() => {
    const incoming = activeCallRef.current
    if (!incoming || !socket) {
      resetToIdle()
      return
    }

    socket.emit('call:reject', { callId: incoming.id })
    resetToIdle()
  }, [resetToIdle, socket])

  const endCurrentCall = useCallback(() => {
    const current = activeCallRef.current
    if (current && socket) {
      socket.emit('call:end', { callId: current.id })
    }
    resetToIdle()
  }, [resetToIdle, socket])

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current
    if (!stream) {
      return
    }
    const nextMuted = !isMuted
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted
    })
    setIsMuted(nextMuted)
  }, [isMuted])

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current
    if (!stream) {
      return
    }
    const nextOff = !isCameraOff
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff
    })
    setIsCameraOff(nextOff)
  }, [isCameraOff])

  const dismissCallError = useCallback(() => setCallError(null), [])
  const dismissMissedNotice = useCallback(() => setMissedCallNotice(null), [])

  const value = useMemo(
    () => ({
      callUiState,
      activeCall,
      localStream,
      remoteStream,
      isMuted,
      isCameraOff,
      durationSeconds,
      callError,
      missedCallNotice,
      startCall,
      acceptIncomingCall,
      rejectIncomingCall,
      endCurrentCall,
      toggleMute,
      toggleCamera,
      dismissCallError,
      dismissMissedNotice,
    }),
    [
      callUiState,
      activeCall,
      localStream,
      remoteStream,
      isMuted,
      isCameraOff,
      durationSeconds,
      callError,
      missedCallNotice,
      startCall,
      acceptIncomingCall,
      rejectIncomingCall,
      endCurrentCall,
      toggleMute,
      toggleCamera,
      dismissCallError,
      dismissMissedNotice,
    ],
  )

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>
}
