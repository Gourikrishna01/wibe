import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { UserAvatar } from '../components/UserAvatar'
import { useCall } from '../hooks/useCall'
import { useNotifications } from '../hooks/useNotifications'
import { useUserNotifications } from '../hooks/useUserNotifications'
import { startOrGetConversation } from '../services/chatApi'
import { extractApiErrorMessage } from '../services/httpClient'
import type { UserNotification } from '../types/notifications'

function formatNotificationDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getTypeLabel(type: UserNotification['type']): {
  label: string
  tone: string
} {
  switch (type) {
    case 'new_message':
      return {
        label: 'Message',
        tone: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-400/30 dark:bg-blue-500/15 dark:text-blue-200',
      }
    case 'incoming_call':
      return {
        label: 'Incoming Call',
        tone: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200',
      }
    case 'missed_call':
      return {
        label: 'Missed Call',
        tone: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200',
      }
    case 'profile_updated':
      return {
        label: 'Profile',
        tone: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-200',
      }
    default:
      return {
        label: 'Activity',
        tone: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200',
      }
  }
}

export function NotificationsPage() {
  const navigate = useNavigate()
  const {
    notifications,
    unreadCount,
    isLoading,
    error,
    reloadNotifications,
    markAsRead,
    markAllAsRead,
  } = useUserNotifications()
  const {
    activeCall,
    callUiState,
    acceptIncomingCall,
    rejectIncomingCall,
    startCall,
  } = useCall()
  const { notifyError, notifySuccess } = useNotifications()

  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [isMarkingAll, setIsMarkingAll] = useState(false)

  const filteredNotifications =
    filter === 'unread'
      ? notifications.filter((n) => !n.isRead)
      : notifications

  const handleMarkOneRead = async (id: string) => {
    setBusyId(id)
    try {
      await markAsRead(id)
    } catch (err) {
      notifyError(extractApiErrorMessage(err, 'Unable to mark notification as read.'))
    } finally {
      setBusyId(null)
    }
  }

  const handleMarkAllRead = async () => {
    setIsMarkingAll(true)
    try {
      await markAllAsRead()
      notifySuccess('All notifications marked as read.')
    } catch (err) {
      notifyError(extractApiErrorMessage(err, 'Unable to mark all as read.'))
    } finally {
      setIsMarkingAll(false)
    }
  }

  const handleNotificationAction = async (item: UserNotification) => {
    if (!item.isRead) {
      void markAsRead(item.id).catch(() => {})
    }

    if (item.type === 'incoming_call') {
      const isLiveRinging =
        callUiState === 'incoming' &&
        activeCall !== null &&
        activeCall.id === item.entityId

      if (isLiveRinging) {
        await acceptIncomingCall()
        return
      }

      navigate('/calls')
      return
    }

    if (item.type === 'missed_call') {
      navigate('/calls')
      return
    }

    if (item.type === 'new_message' && item.senderId) {
      setBusyId(item.id)
      try {
        const conversation = await startOrGetConversation(item.senderId)
        navigate(`/messages?conversationId=${conversation.id}`)
      } catch {
        navigate('/messages')
      } finally {
        setBusyId(null)
      }
      return
    }

    if (item.type === 'profile_updated') {
      navigate('/profile')
    }
  }

  return (
    <AppShell
      title="Notifications"
      subtitle="Real-time updates for messages, calls, and account activity"
      actions={
        <button
          type="button"
          disabled={unreadCount === 0 || isMarkingAll}
          onClick={() => void handleMarkAllRead()}
          className="rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-100 dark:hover:bg-violet-500/25"
        >
          {isMarkingAll ? 'Updating...' : 'Mark All as Read'}
        </button>
      }
    >
      <div className="space-y-6">
        {/* Filter & Summary Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/85 px-4 py-3 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/75">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === 'all'
                  ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === 'unread'
                  ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          <button
            type="button"
            onClick={() => void reloadNotifications()}
            className="text-xs font-medium text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            Refresh
          </button>
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {isLoading && notifications.length === 0 ? (
          <div className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white/85 p-8 text-sm text-slate-600 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:text-slate-300">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
            <span>Loading notifications...</span>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 p-10 text-center dark:border-white/15 dark:bg-slate-900/60">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {filter === 'unread'
                ? 'You are all caught up'
                : 'No notifications yet'}
            </h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {filter === 'unread'
                ? 'All your notifications have been marked as read.'
                : 'Notifications for new messages, incoming calls, missed calls, and activity will appear here.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredNotifications.map((item) => {
              const typeBadge = getTypeLabel(item.type)
              const isLiveIncomingCall =
                item.type === 'incoming_call' &&
                callUiState === 'incoming' &&
                activeCall !== null &&
                activeCall.id === item.entityId

              return (
                <article
                  key={item.id}
                  className={`rounded-2xl border p-4 shadow-sm transition backdrop-blur-xl sm:p-5 ${
                    item.isRead
                      ? 'border-slate-200 bg-white/80 dark:border-white/8 dark:bg-slate-900/60'
                      : 'border-violet-300 bg-white shadow-lg shadow-violet-900/5 dark:border-violet-400/35 dark:bg-slate-900/90 dark:shadow-indigo-950/40'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <button
                      type="button"
                      onClick={() => void handleNotificationAction(item)}
                      className="flex min-w-0 flex-1 items-start gap-3.5 text-left"
                    >
                      {item.sender ? (
                        <UserAvatar
                          fullName={item.sender.fullName}
                          profileImage={item.sender.profileImage}
                          size="md"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 to-blue-600 text-sm font-bold text-white">
                          W
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {!item.isRead && (
                            <span
                              title="Unread"
                              className="h-2 w-2 shrink-0 rounded-full bg-violet-500 dark:bg-violet-400"
                            />
                          )}
                          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                            {item.title}
                          </h2>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${typeBadge.tone}`}
                          >
                            {typeBadge.label}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.isRead ? 'Read' : 'Unread'}
                          </span>
                        </div>

                        <p className="break-words text-sm text-slate-600 dark:text-slate-300">{item.message}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {formatNotificationDate(item.createdAt)}
                        </p>
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      {isLiveIncomingCall && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (!item.isRead) void markAsRead(item.id).catch(() => {})
                              void acceptIncomingCall()
                            }}
                            className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
                          >
                            Accept Call
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!item.isRead) void markAsRead(item.id).catch(() => {})
                              rejectIncomingCall()
                            }}
                            className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {!isLiveIncomingCall &&
                        (item.type === 'incoming_call' || item.type === 'missed_call') &&
                        item.sender && (
                          <button
                            type="button"
                            disabled={callUiState !== 'idle'}
                            onClick={() => {
                              if (!item.isRead) void markAsRead(item.id).catch(() => {})
                              void startCall({
                                receiverId: item.sender!.id,
                                callType: item.title.toLowerCase().includes('video')
                                  ? 'video'
                                  : 'audio',
                                peerName: item.sender!.fullName,
                              })
                            }}
                            className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:from-violet-500 hover:to-blue-500 disabled:opacity-50"
                          >
                            Call Back
                          </button>
                        )}

                      {!item.isRead && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleMarkOneRead(item.id)}
                          className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                        >
                          {busyId === item.id ? 'Saving...' : 'Mark as Read'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}
