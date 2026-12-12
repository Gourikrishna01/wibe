import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useCall } from '../hooks/useCall'
import { UserAvatar } from './UserAvatar'

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function CallOverlay() {
  const { user } = useAuth()
  const {
    callUiState,
    activeCall,
    localStream,
    remoteStream,
    isMuted,
    isCameraOff,
    durationSeconds,
    callError,
    missedCallNotice,
    acceptIncomingCall,
    rejectIncomingCall,
    endCurrentCall,
    toggleMute,
    toggleCamera,
    startCall,
    dismissCallError,
    dismissMissedNotice,
  } = useCall()

  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null)

  const hasRemoteVideo = Boolean(
    remoteStream && remoteStream.getVideoTracks().length > 0,
  )

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream
    }
  }, [localStream, callUiState, isCameraOff])

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream
    }
  }, [remoteStream, callUiState, hasRemoteVideo])

  // Floating Missed Call Notice when idle
  if (callUiState === 'idle') {
    if (!missedCallNotice) {
      return null
    }

    return (
      <div className="fixed right-4 bottom-4 z-50 w-full max-w-sm px-4 sm:px-0">
        <div className="rounded-2xl border border-rose-300 bg-white/95 p-4 shadow-2xl backdrop-blur-xl dark:border-rose-400/35 dark:bg-slate-900/95">
          <div className="flex items-start gap-3">
            <UserAvatar
              fullName={missedCallNotice.caller.fullName}
              profileImage={missedCallNotice.caller.profileImage}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Missed {missedCallNotice.callType} call
              </p>
              <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                From {missedCallNotice.caller.fullName} (@
                {missedCallNotice.caller.username})
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = missedCallNotice
                    dismissMissedNotice()
                    void startCall({
                      receiverId: target.caller.id,
                      conversationId: target.conversationId,
                      callType: target.callType,
                      peerName: target.caller.fullName,
                    })
                  }}
                  className="rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Call back
                </button>
                <Link
                  to="/calls"
                  onClick={dismissMissedNotice}
                  className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Call history
                </Link>
                <button
                  type="button"
                  onClick={dismissMissedNotice}
                  className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!activeCall) {
    return null
  }

  const isCaller = activeCall.callerId === user?.id
  const peer = isCaller ? activeCall.receiver : activeCall.caller
  const isVideoCall = activeCall.callType === 'video'

  // Incoming Call Screen
  if (callUiState === 'incoming') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Incoming call"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xl dark:bg-slate-950/85"
      >
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white/95 p-8 text-center shadow-2xl dark:border-white/15 dark:bg-slate-900/95">
          <span className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3.5 py-1 text-xs font-medium text-violet-700 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-200">
            <span className="h-2 w-2 animate-ping rounded-full bg-violet-500 dark:bg-violet-400" />
            Incoming {isVideoCall ? 'Video' : 'Audio'} Call
          </span>

          <div className="mt-6 flex justify-center">
            <div className="rounded-full bg-gradient-to-tr from-violet-500/20 to-blue-500/20 p-2 ring-2 ring-violet-400/40 dark:from-violet-500/30 dark:to-blue-500/30">
              <UserAvatar
                fullName={peer.fullName}
                profileImage={peer.profileImage}
                size="xl"
              />
            </div>
          </div>

          <h2 className="mt-5 text-2xl font-bold text-slate-900 dark:text-white">{peer.fullName}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">@{peer.username}</p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-center sm:gap-4">
            <button
              type="button"
              onClick={rejectIncomingCall}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-rose-950/60 transition hover:bg-rose-500"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91" />
                <line x1="23" y1="1" x2="1" y2="23" />
              </svg>
              <span>Reject</span>
            </button>
            <button
              type="button"
              onClick={() => void acceptIncomingCall()}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-950/60 transition hover:bg-emerald-500"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>Accept</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Active / Ringing / Connecting Audio or Video Call Screen
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isVideoCall ? 'Video' : 'Audio'} call`}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#F4F6FB]/95 p-4 text-slate-900 backdrop-blur-2xl sm:p-6 dark:bg-[#060A1A]/95 dark:text-white"
    >
      {/* Remote audio playback element for both audio and video calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Call Bar */}
      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white/85 px-4 py-3 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/80">
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar
            fullName={peer.fullName}
            profileImage={peer.profileImage}
            size="sm"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {peer.fullName}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              @{peer.username} · {isVideoCall ? 'Video Call' : 'Audio Call'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:border-white/10 dark:bg-slate-950/70 dark:text-white">
          <span
            className={`h-2 w-2 rounded-full ${
              callUiState === 'active'
                ? 'bg-emerald-500 dark:bg-emerald-400'
                : 'animate-pulse bg-amber-400'
            }`}
          />
          <span>
            {callUiState === 'active'
              ? formatDuration(durationSeconds)
              : callUiState === 'connecting'
                ? 'Connecting...'
                : 'Ringing...'}
          </span>
        </div>
      </div>

      {callError && (
        <div className="relative z-10 mx-auto mt-3 flex w-full max-w-5xl items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs text-rose-800 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-100">
          <span className="min-w-0 break-words">{callError}</span>
          <button
            type="button"
            onClick={dismissCallError}
            className="shrink-0 rounded-lg px-2 py-1 font-medium text-rose-700 hover:bg-rose-100 dark:text-rose-200 dark:hover:bg-white/10"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Center Stage: Video or Audio Screen */}
      <div className="relative mx-auto my-4 flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center overflow-hidden rounded-3xl border border-slate-200 bg-white/85 shadow-xl dark:border-white/10 dark:bg-slate-900/70 dark:shadow-2xl">
        {isVideoCall ? (
          <>
            {hasRemoteVideo ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full bg-slate-950 object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-center">
                <UserAvatar
                  fullName={peer.fullName}
                  profileImage={peer.profileImage}
                  size="xl"
                />
                <p className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                  {peer.fullName}
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {callUiState === 'active'
                    ? 'Waiting for remote camera...'
                    : callUiState === 'connecting'
                      ? 'Establishing encrypted media...'
                      : 'Ringing...'}
                </p>
              </div>
            )}

            {/* Local Picture-in-Picture Video */}
            <div className="absolute right-3 bottom-3 h-28 w-20 overflow-hidden rounded-2xl border border-slate-300 bg-slate-900 shadow-xl sm:right-5 sm:bottom-5 sm:h-40 sm:w-56 dark:border-white/20 dark:bg-slate-950">
              {localStream && !isCameraOff ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full -scale-x-100 object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-slate-100 text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  Camera off
                </div>
              )}
            </div>
          </>
        ) : (
          /* Audio Call Screen */
          <div className="flex flex-col items-center justify-center p-8 text-center">
            <div className="rounded-full bg-gradient-to-tr from-violet-600/20 via-indigo-600/15 to-blue-600/20 p-4 ring-2 ring-violet-400/35 dark:from-violet-600/30 dark:via-indigo-600/20 dark:to-blue-600/30">
              <UserAvatar
                fullName={peer.fullName}
                profileImage={peer.profileImage}
                size="xl"
              />
            </div>
            <h2 className="mt-6 text-2xl font-bold text-slate-900 dark:text-white">
              {peer.fullName}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">@{peer.username}</p>
            <p className="mt-4 rounded-full border border-violet-200 bg-violet-50 px-4 py-1.5 font-mono text-sm text-violet-700 dark:border-white/10 dark:bg-slate-950/70 dark:text-violet-200">
              {callUiState === 'active'
                ? formatDuration(durationSeconds)
                : callUiState === 'connecting'
                  ? 'Connecting audio...'
                  : 'Ringing...'}
            </p>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="relative z-10 mx-auto flex w-full max-w-md flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white/90 px-3.5 py-3 shadow-lg backdrop-blur-xl sm:flex-nowrap sm:gap-4 sm:px-4 sm:py-3.5 dark:border-white/10 dark:bg-slate-900/90">
        <button
          type="button"
          onClick={toggleMute}
          className={`flex min-w-[96px] flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition sm:px-4 sm:text-sm ${
            isMuted
              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-200'
              : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          <svg
            className="h-4 w-4 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            {isMuted ? (
              <>
                <line x1="1" y1="1" x2="23" y2="23" />
                <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" />
                <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </>
            ) : (
              <>
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </>
            )}
          </svg>
          <span>{isMuted ? 'Unmute' : 'Mute'}</span>
        </button>

        {isVideoCall && (
          <button
            type="button"
            onClick={toggleCamera}
            className={`flex min-w-[116px] flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition sm:px-4 sm:text-sm ${
              isCameraOff
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-200'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <svg
              className="h-4 w-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              {isCameraOff ? (
                <>
                  <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </>
              ) : (
                <>
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                </>
              )}
            </svg>
            <span>{isCameraOff ? 'Camera On' : 'Camera Off'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={endCurrentCall}
          className="flex min-w-[104px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-rose-950/60 transition hover:bg-rose-500 sm:px-4 sm:text-sm"
        >
          <svg
            className="h-4 w-4 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91" />
            <line x1="23" y1="1" x2="1" y2="23" />
          </svg>
          <span>End Call</span>
        </button>
      </div>
    </div>
  )
}
