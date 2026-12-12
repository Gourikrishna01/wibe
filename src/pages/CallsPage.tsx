import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { UserAvatar } from '../components/UserAvatar'
import { useAuth } from '../hooks/useAuth'
import { useCall } from '../hooks/useCall'
import { useSocket } from '../hooks/useSocket'
import { useUserNotifications } from '../hooks/useUserNotifications'
import { fetchCallHistory } from '../services/callsApi'
import { extractApiErrorMessage } from '../services/httpClient'
import type { CallRecord, CallStatus } from '../types/calls'

type CallFilter = 'all' | 'completed' | 'missed' | 'rejected'

function formatCallDuration(seconds: number): string {
  if (!seconds || seconds <= 0) {
    return '0:00'
  }
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

function getStatusBadge(status: CallStatus, isIncoming: boolean): {
  label: string
  className: string
} {
  if (status === 'missed') {
    return {
      label: isIncoming ? 'Missed' : 'No Answer',
      className:
        'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200',
    }
  }
  if (status === 'rejected') {
    return {
      label: 'Rejected',
      className:
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200',
    }
  }
  if (status === 'ended' || status === 'accepted') {
    return {
      label: isIncoming ? 'Completed · Incoming' : 'Completed · Outgoing',
      className:
        'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200',
    }
  }
  return {
    label: 'Ringing',
    className:
      'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-200',
  }
}

export function CallsPage() {
  const { user } = useAuth()
  const { startCall, callUiState } = useCall()
  const { socket } = useSocket()
  const { unreadMissedCallCount, markMissedCallsAsRead } = useUserNotifications()

  const [calls, setCalls] = useState<CallRecord[]>([])
  const [newlySeenIds, setNewlySeenIds] = useState<string[]>([])
  const [filter, setFilter] = useState<CallFilter>('all')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    fetchCallHistory()
      .then((list) => {
        if (!active) {
          return
        }
        setCalls(list)
        setError(null)

        const unseenIds = list
          .filter(
            (c) =>
              c.status === 'missed' &&
              c.receiverId === user?.id &&
              !c.receiverSeenAt,
          )
          .map((c) => c.id)

        if (unseenIds.length > 0) {
          setNewlySeenIds((prev) => Array.from(new Set([...prev, ...unseenIds])))
          void markMissedCallsAsRead().catch(() => {})
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load call history.'))
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [callUiState, user?.id, markMissedCallsAsRead])

  useEffect(() => {
    if (!socket) {
      return
    }

    const handleCallMissed = (payload: { call?: CallRecord }) => {
      const missed = payload?.call
      if (!missed) {
        return
      }
      setCalls((prev) => {
        const exists = prev.some((c) => c.id === missed.id)
        return exists
          ? prev.map((c) => (c.id === missed.id ? missed : c))
          : [missed, ...prev]
      })
      if (missed.receiverId === user?.id) {
        setNewlySeenIds((prev) =>
          prev.includes(missed.id) ? prev : [...prev, missed.id],
        )
        void markMissedCallsAsRead().catch(() => {})
      }
    }

    socket.on('call:missed', handleCallMissed)
    return () => {
      socket.off('call:missed', handleCallMissed)
    }
  }, [socket, user?.id, markMissedCallsAsRead])

  const counts = useMemo(
    () => ({
      all: calls.length,
      completed: calls.filter((c) => c.status === 'ended' || c.status === 'accepted').length,
      missed: calls.filter((c) => c.status === 'missed').length,
      rejected: calls.filter((c) => c.status === 'rejected').length,
    }),
    [calls],
  )

  const filteredCalls = useMemo(() => {
    switch (filter) {
      case 'completed':
        return calls.filter((c) => c.status === 'ended' || c.status === 'accepted')
      case 'missed':
        return calls.filter((c) => c.status === 'missed')
      case 'rejected':
        return calls.filter((c) => c.status === 'rejected')
      default:
        return calls
    }
  }, [calls, filter])

  const missedIncomingCount = calls.filter(
    (c) => c.status === 'missed' && c.receiverId === user?.id,
  ).length

  return (
    <AppShell
      title="Call History"
      subtitle="Completed, missed, and rejected audio & video calls"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {missedIncomingCount > 0 && (
            <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200">
              {missedIncomingCount} missed {missedIncomingCount === 1 ? 'call' : 'calls'}
            </span>
          )}
          {unreadMissedCallCount > 0 && (
            <button
              type="button"
              onClick={() => void markMissedCallsAsRead()}
              className="rounded-xl border border-rose-200 bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
            >
              Mark missed read
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/85 px-4 py-3 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/75">
          {(
            [
              { key: 'all', label: `All (${counts.all})` },
              { key: 'completed', label: `Completed (${counts.completed})` },
              { key: 'missed', label: `Missed (${counts.missed})` },
              { key: 'rejected', label: `Rejected (${counts.rejected})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === tab.key
                  ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {isLoading ? (
          <div className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white/85 p-8 text-sm text-slate-600 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:text-slate-300">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
            <span>Loading call history...</span>
          </div>
        ) : filteredCalls.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 p-10 text-center dark:border-white/15 dark:bg-slate-900/60">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {filter === 'all' ? 'No calls yet' : `No ${filter} calls`}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Open a conversation in Messages to start an audio or video call.
            </p>
            <Link
              to="/messages"
              className="mt-5 inline-block rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Go to Messages
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCalls.map((call) => {
              const isIncoming = call.receiverId === user?.id
              const peer = isIncoming ? call.caller : call.receiver
              const badge = getStatusBadge(call.status, isIncoming)
              const isNewMissed =
                call.status === 'missed' &&
                isIncoming &&
                newlySeenIds.includes(call.id)

              return (
                <div
                  key={call.id}
                  className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 shadow-sm backdrop-blur-xl transition sm:flex-row sm:items-center ${
                    isNewMissed
                      ? 'border-rose-300 bg-rose-50/75 ring-1 ring-rose-400/40 hover:border-rose-400 dark:border-rose-400/35 dark:bg-rose-500/10 dark:hover:border-rose-400/55'
                      : 'border-slate-200 bg-white/85 hover:border-violet-300 dark:border-white/10 dark:bg-slate-900/75 dark:hover:border-violet-400/30'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <UserAvatar
                      fullName={peer.fullName}
                      profileImage={peer.profileImage}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {peer.fullName}
                        </p>
                        {isNewMissed && (
                          <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                            New
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 capitalize dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                          {call.callType}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        @{peer.username} ·{' '}
                        {new Date(call.startedAt).toLocaleString()} · Duration{' '}
                        {formatCallDuration(call.durationSeconds)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={callUiState !== 'idle'}
                      onClick={() =>
                        void startCall({
                          receiverId: peer.id,
                          conversationId: call.conversationId,
                          callType: 'audio',
                          peerName: peer.fullName,
                        })
                      }
                      className="rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      Audio Call
                    </button>
                    <button
                      type="button"
                      disabled={callUiState !== 'idle'}
                      onClick={() =>
                        void startCall({
                          receiverId: peer.id,
                          conversationId: call.conversationId,
                          callType: 'video',
                          peerName: peer.fullName,
                        })
                      }
                      className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:from-violet-500 hover:to-blue-500 disabled:opacity-50"
                    >
                      Video Call
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
