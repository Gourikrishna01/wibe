import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { UserAvatar } from '../components/UserAvatar'
import { isMessageSentByUser } from '../features/messaging/messageOwnership'
import { useApiHealth } from '../hooks/useApiHealth'
import { useAuth } from '../hooks/useAuth'
import { useCall } from '../hooks/useCall'
import { useSocket } from '../hooks/useSocket'
import { useUserNotifications } from '../hooks/useUserNotifications'
import {
  fetchConversations,
  startOrGetConversation,
} from '../services/chatApi'
import { extractApiErrorMessage } from '../services/httpClient'
import { fetchDiscoverPeople, fetchMyProfile } from '../services/profileApi'
import { fetchSettings } from '../services/settingsApi'
import type { AuthUser, DiscoverUser } from '../types/auth'
import type { ChatMessage, ConversationItem, MessagesReadEvent } from '../types/chat'
import type { UserNotification } from '../types/notifications'

function calculateProfileCompletion(profile: AuthUser): number {
  const checks = [
    Boolean(profile.fullName),
    Boolean(profile.username),
    Boolean(profile.profileImage),
    Boolean(profile.dateOfBirth),
    Boolean(profile.gender),
    Boolean(profile.location),
    Boolean(profile.bio),
    profile.interests.length > 0,
  ]
  const completed = checks.filter(Boolean).length
  return Math.round((completed / checks.length) * 100)
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { user, setAuthenticatedUser } = useAuth()
  const { socket } = useSocket()
  const {
    notifications,
    unreadCount,
    unreadMessageCount,
    markAsRead,
  } = useUserNotifications()
  const { activeCall, callUiState, acceptIncomingCall } = useCall()
  const health = useApiHealth()

  const handleNotificationOpen = useCallback(
    async (item: UserNotification) => {
      if (!item.isRead) {
        void markAsRead(item.id)
      }

      if (item.type === 'new_message' && item.senderId) {
        try {
          const conversation = await startOrGetConversation(item.senderId)
          navigate(`/messages?conversationId=${conversation.id}`)
          return
        } catch {
          navigate('/messages')
          return
        }
      }

      if (item.type === 'incoming_call' || item.type === 'missed_call') {
        navigate('/calls')
        return
      }

      navigate('/notifications')
    },
    [markAsRead, navigate],
  )

  const [profile, setProfile] = useState<AuthUser | null>(user)
  const [discoverUsers, setDiscoverUsers] = useState<DiscoverUser[]>([])
  const [recentConversations, setRecentConversations] = useState<ConversationItem[]>([])
  const recentConversationsRef = useRef<ConversationItem[]>(recentConversations)
  const [showOnlineStatus, setShowOnlineStatus] = useState(true)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    recentConversationsRef.current = recentConversations
  }, [recentConversations])

  useEffect(() => {
    let active = true

    async function loadDashboard() {
      setIsLoading(true)
      setError(null)
      try {
        const [freshProfile, people, conversations, settings] = await Promise.all([
          fetchMyProfile(),
          fetchDiscoverPeople(),
          fetchConversations(),
          fetchSettings(),
        ])
        if (!active) {
          return
        }
        setProfile(freshProfile)
        setAuthenticatedUser(freshProfile)
        setDiscoverUsers(people)
        setRecentConversations(conversations)
        setShowOnlineStatus(settings.privacy.showOnlineStatus)
      } catch (err) {
        if (!active) {
          return
        }
        setError(
          extractApiErrorMessage(err, 'Unable to load dashboard data from the server.'),
        )
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadDashboard()

    return () => {
      active = false
    }
  }, [setAuthenticatedUser])

  useEffect(() => {
    if (!socket) {
      return
    }

    const handlePresence = (event: { userId: string; isOnline: boolean }) => {
      setDiscoverUsers((prev) =>
        prev.map((person) =>
          person.id === event.userId
            ? { ...person, isOnline: event.isOnline }
            : person,
        ),
      )
      setRecentConversations((prev) =>
        prev.map((conv) =>
          conv.participant.id === event.userId
            ? {
                ...conv,
                participant: {
                  ...conv.participant,
                  isOnline: event.isOnline,
                },
              }
            : conv,
        ),
      )
    }

    const handleNewMessage = (incoming: ChatMessage) => {
      const exists = recentConversationsRef.current.some(
        (conv) => conv.id === incoming.conversationId,
      )
      if (!exists) {
        void fetchConversations()
          .then((conversations) => {
            setRecentConversations(conversations)
          })
          .catch(() => {})
        return
      }

      setRecentConversations((prev) => {
        const updated = prev.map((conv) => {
          if (conv.id !== incoming.conversationId) {
            return conv
          }
          const isDuplicateLast = conv.lastMessage?.id === incoming.id
          const isIncomingToMe = !isMessageSentByUser(incoming, user?.id)
          return {
            ...conv,
            lastMessage: incoming,
            lastMessageAt: incoming.createdAt,
            unreadCount:
              isIncomingToMe && !isDuplicateLast
                ? conv.unreadCount + 1
                : conv.unreadCount,
          }
        })
        return [...updated].sort(
          (a, b) =>
            new Date(b.lastMessageAt).getTime() -
            new Date(a.lastMessageAt).getTime(),
        )
      })
    }

    const handleMessagesRead = (event: MessagesReadEvent) => {
      setRecentConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== event.conversationId) {
            return conv
          }
          const nextUnread =
            event.readerId === user?.id ? 0 : conv.unreadCount
          const nextLastMessage =
            conv.lastMessage && event.messageIds.includes(conv.lastMessage.id)
              ? { ...conv.lastMessage, isRead: true }
              : conv.lastMessage
          return {
            ...conv,
            unreadCount: nextUnread,
            lastMessage: nextLastMessage,
          }
        }),
      )
    }

    socket.on('presence:update', handlePresence)
    socket.on('new_message', handleNewMessage)
    socket.on('messages_read', handleMessagesRead)
    return () => {
      socket.off('presence:update', handlePresence)
      socket.off('new_message', handleNewMessage)
      socket.off('messages_read', handleMessagesRead)
    }
  }, [socket, user?.id])

  const activeProfile = profile ?? user
  const onlineMembers = discoverUsers.filter((person) => person.isOnline)
  const completion = activeProfile ? calculateProfileCompletion(activeProfile) : 0

  const missingFields: string[] = []
  if (activeProfile) {
    if (!activeProfile.profileImage) missingFields.push('profile picture')
    if (!activeProfile.dateOfBirth) missingFields.push('date of birth')
    if (!activeProfile.gender) missingFields.push('gender')
    if (!activeProfile.location) missingFields.push('location')
    if (!activeProfile.bio) missingFields.push('bio')
    if (activeProfile.interests.length === 0) missingFields.push('interests')
  }

  return (
    <AppShell
      title="Dashboard"
      subtitle="Your social & dating hub connected to WibeSocial API"
      actions={
        <div className="flex items-center gap-2.5">
          <Link
            to="/notifications"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-100 sm:text-sm dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <svg
              className="h-4 w-4 text-violet-600 dark:text-violet-300"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            <span>Notifications</span>
            <span
              className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                unreadCount > 0
                  ? 'bg-gradient-to-r from-violet-500 to-blue-500 text-white'
                  : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'
              }`}
            >
              {unreadCount}
            </span>
          </Link>
          <Link
            to="/profile"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-950/60 transition hover:from-violet-500 hover:via-indigo-500 hover:to-blue-500 sm:text-sm"
          >
            <span>Edit Profile</span>
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {error && <AlertBanner variant="error" message={error} />}

        {/* Welcome Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-white via-indigo-50/70 to-violet-50/70 p-6 shadow-xl backdrop-blur-xl sm:p-8 dark:border-white/10 dark:from-slate-900/90 dark:via-indigo-950/50 dark:to-slate-900/90 dark:shadow-2xl">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-100/80 px-3 py-1 text-xs font-medium text-violet-700 dark:border-violet-400/25 dark:bg-violet-500/10 dark:text-violet-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                Signed in with PostgreSQL + JWT
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                Welcome back, {activeProfile?.fullName ?? 'Member'}
              </h2>
              <p className="max-w-xl text-sm text-slate-600 dark:text-slate-300">
                Manage your profile, explore registered members, chat in real
                time, and connect with instant audio or video calls.
              </p>
            </div>

            <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white/85 px-5 py-4 shadow-sm dark:border-white/10 dark:bg-slate-950/60">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Profile completion
                </p>
                <p className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-white">
                  {completion}%
                </p>
              </div>
              <div className="h-12 w-28 space-y-2 pt-2">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-blue-500 transition-all"
                    style={{ width: `${completion}%` }}
                  />
                </div>
                <Link
                  to="/profile"
                  className="block text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
                >
                  {completion < 100 ? 'Complete profile →' : 'View profile →'}
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Main Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Profile Summary */}
          <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl lg:col-span-7 dark:border-white/10 dark:bg-slate-900/70">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Profile Summary
              </h3>
              <Link
                to="/profile"
                className="text-xs font-medium text-violet-600 transition hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
              >
                Manage profile
              </Link>
            </div>

            {isLoading && !activeProfile ? (
              <div className="mt-5 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
                <span>Loading your profile...</span>
              </div>
            ) : activeProfile ? (
              <div className="mt-5 space-y-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <UserAvatar
                    fullName={activeProfile.fullName}
                    profileImage={activeProfile.profileImage}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-lg font-semibold text-slate-900 dark:text-white">
                      {activeProfile.fullName}
                    </p>
                    <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                      @{activeProfile.username} · {activeProfile.email}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 dark:border-white/10 dark:bg-white/5">
                        {activeProfile.location || 'Location not set'}
                      </span>
                      <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 dark:border-white/10 dark:bg-white/5">
                        {activeProfile.gender || 'Gender not set'}
                      </span>
                      <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 dark:border-white/10 dark:bg-white/5">
                        {activeProfile.dateOfBirth
                          ? `DOB: ${activeProfile.dateOfBirth}`
                          : 'DOB not set'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Bio</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {activeProfile.bio ||
                      'No bio added yet. Tell people a bit about yourself in My Profile.'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Interests</p>
                  {activeProfile.interests.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {activeProfile.interests.map((interest) => (
                        <span
                          key={interest}
                          className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-medium text-violet-700 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-200"
                        >
                          {interest}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                      No interests selected yet.
                    </p>
                  )}
                </div>
              </div>
            ) : null}
          </section>

          {/* Notifications Section */}
          <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl lg:col-span-5 dark:border-white/10 dark:bg-slate-900/70">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </span>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Notifications
                </h3>
                {unreadCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-violet-500 to-blue-500 px-1.5 text-[11px] font-bold text-white">
                    {unreadCount} unread
                  </span>
                )}
              </div>
              <Link
                to="/notifications"
                className="text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
              >
                View all
              </Link>
            </div>

            <div className="mt-4 space-y-2.5">
              {notifications.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/75 p-4 text-center dark:border-white/15 dark:bg-slate-950/50">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No notifications yet. Activity alerts will appear here.
                  </p>
                </div>
              ) : (
                notifications.slice(0, 3).map((item) => {
                  const isLiveCall =
                    item.type === 'incoming_call' &&
                    callUiState === 'incoming' &&
                    activeCall?.id === item.entityId

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => void handleNotificationOpen(item)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          void handleNotificationOpen(item)
                        }
                      }}
                      className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                        item.isRead
                          ? 'border-slate-200 bg-slate-50/90 hover:border-slate-300 dark:border-white/8 dark:bg-slate-950/50 dark:hover:border-white/20'
                          : 'border-violet-300 bg-violet-50/85 hover:border-violet-400 dark:border-violet-400/40 dark:bg-violet-500/12 dark:hover:border-violet-400/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {!item.isRead && (
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full bg-violet-600 dark:bg-violet-400"
                              />
                            )}
                            <p
                              className={`truncate text-xs text-slate-900 dark:text-white ${
                                item.isRead ? 'font-medium' : 'font-bold'
                              }`}
                            >
                              {item.title}
                            </p>
                          </div>
                          <p
                            className={`mt-0.5 line-clamp-2 text-xs ${
                              item.isRead
                                ? 'text-slate-600 dark:text-slate-300'
                                : 'font-medium text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {item.message}
                          </p>
                        </div>
                        {!item.isRead && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation()
                              void markAsRead(item.id)
                            }}
                            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                          >
                            Read
                          </button>
                        )}
                      </div>
                      {isLiveCall && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            if (!item.isRead) void markAsRead(item.id)
                            void acceptIncomingCall()
                          }}
                          className="mt-2 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          Accept Call
                        </button>
                      )}
                    </div>
                  )
                })
              )}

              {missingFields.length > 0 && (
                <div className="rounded-2xl border border-violet-200 bg-violet-50/90 p-4 dark:border-violet-400/25 dark:bg-violet-500/10">
                  <p className="text-sm font-medium text-violet-900 dark:text-violet-100">
                    Complete your profile ({completion}%)
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-violet-700 dark:text-violet-200/80">
                    Add your {missingFields.slice(0, 3).join(', ')}
                    {missingFields.length > 3 ? ', and more' : ''} so people
                    can discover you.
                  </p>
                  <Link
                    to="/profile"
                    className="mt-2 inline-block text-xs font-semibold text-violet-700 hover:text-violet-800 dark:text-violet-300 dark:hover:text-violet-200"
                  >
                    Update profile →
                  </Link>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    Backend Service Status
                  </p>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      health.status === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : health.status === 'error'
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        health.status === 'ok'
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : health.status === 'error'
                            ? 'bg-rose-500 dark:bg-rose-400'
                            : 'bg-amber-400 dark:bg-amber-300'
                      }`}
                    />
                    {health.status === 'ok'
                      ? 'Healthy'
                      : health.status === 'error'
                        ? 'Offline'
                        : 'Checking'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {activeProfile?.createdAt
                    ? `Account created on ${new Date(activeProfile.createdAt).toLocaleDateString()}`
                    : 'Authenticated session active'}
                </p>
              </div>
            </div>
          </section>

          {/* Discover People Section */}
          <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl lg:col-span-7 dark:border-white/10 dark:bg-slate-900/70">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Discover People
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Registered members from PostgreSQL
                </p>
              </div>
              <Link
                to="/discover"
                className="text-xs font-medium text-violet-600 transition hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
              >
                View all
              </Link>
            </div>

            {isLoading ? (
              <div className="mt-5 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
                <span>Loading members...</span>
              </div>
            ) : discoverUsers.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50/75 p-6 text-center dark:border-white/15 dark:bg-slate-950/50">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No other members registered yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Real accounts created through registration will appear here
                  automatically.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {discoverUsers.slice(0, 4).map((person) => (
                  <div
                    key={person.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 transition hover:border-violet-300 dark:border-white/8 dark:bg-slate-950/60 dark:hover:border-violet-400/30"
                  >
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        fullName={person.fullName}
                        profileImage={person.profileImage}
                        size="sm"
                        showPresence
                        isOnline={Boolean(person.isOnline)}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {person.fullName}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          @{person.username}
                          {person.location ? ` · ${person.location}` : ''}
                        </p>
                      </div>
                    </div>
                    {person.bio && (
                      <p className="mt-2.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                        {person.bio}
                      </p>
                    )}
                    {person.interests.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {person.interests.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 border-t border-slate-200 pt-2 dark:border-white/10">
                      <Link
                        to={`/users/${person.id}`}
                        className="text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
                      >
                        View Profile →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Online Users & Recent Conversations */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/70">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Online Status
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs ${
                    showOnlineStatus
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                      : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-500/30 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      showOnlineStatus ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-slate-400'
                    }`}
                  />
                  {showOnlineStatus ? 'Visible' : 'Hidden'}
                </span>
              </div>

              {activeProfile && (
                <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 dark:border-white/8 dark:bg-slate-950/60">
                  <UserAvatar
                    fullName={activeProfile.fullName}
                    profileImage={activeProfile.profileImage}
                    size="sm"
                    showPresence
                    isOnline={showOnlineStatus}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {activeProfile.fullName} (You)
                    </p>
                    <p
                      className={`text-xs ${
                        showOnlineStatus ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {showOnlineStatus
                        ? 'Online status visible to members'
                        : 'Online status hidden in Privacy Settings'}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Members Online ({onlineMembers.length})
                  </p>
                  <Link
                    to="/settings"
                    className="text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
                  >
                    Privacy Settings →
                  </Link>
                </div>

                {onlineMembers.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/75 px-3 py-2.5 text-xs text-slate-500 dark:border-white/10 dark:bg-slate-950/40 dark:text-slate-400">
                    No other members currently online.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {onlineMembers.slice(0, 6).map((person) => (
                      <Link
                        key={person.id}
                        to={`/users/${person.id}`}
                        className="inline-flex max-w-full items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-100/70 dark:border-emerald-400/20 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:border-emerald-400/45 dark:hover:bg-slate-900"
                      >
                        <UserAvatar
                          fullName={person.fullName}
                          profileImage={person.profileImage}
                          size="sm"
                          showPresence
                          isOnline
                        />
                        <span className="truncate font-medium">
                          {person.fullName}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/70">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Recent Conversations
                  </h3>
                  {unreadMessageCount > 0 && (
                    <span
                      aria-label={`${unreadMessageCount} unread messages`}
                      className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-rose-600 to-red-600 px-1.5 text-[11px] font-bold text-white shadow-sm"
                    >
                      {unreadMessageCount > 99 ? '99+' : unreadMessageCount} unread
                    </span>
                  )}
                </div>
                <Link
                  to="/messages"
                  className="text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
                >
                  Open
                </Link>
              </div>
              {recentConversations.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/75 p-5 text-center dark:border-white/15 dark:bg-slate-950/50">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    No conversations yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Message someone from Discover People to start a real-time chat.
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {recentConversations.slice(0, 3).map((conv) => {
                    const hasUnread = conv.unreadCount > 0

                    return (
                      <Link
                        key={conv.id}
                        to={`/messages?conversationId=${conv.id}`}
                        className={`flex items-center gap-3 rounded-2xl border p-3 transition ${
                          hasUnread
                            ? 'border-rose-300 bg-rose-50/85 hover:border-rose-400 dark:border-rose-400/40 dark:bg-rose-500/12 dark:hover:border-rose-400/60'
                            : 'border-slate-200 bg-slate-50/90 hover:border-violet-300 dark:border-white/8 dark:bg-slate-950/60 dark:hover:border-violet-400/35'
                        }`}
                      >
                        <UserAvatar
                          fullName={conv.participant.fullName}
                          profileImage={conv.participant.profileImage}
                          size="sm"
                          showPresence
                          isOnline={Boolean(conv.participant.isOnline)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {hasUnread && (
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full bg-rose-600 dark:bg-rose-400"
                              />
                            )}
                            <p
                              className={`truncate text-sm text-slate-900 dark:text-white ${
                                hasUnread ? 'font-bold' : 'font-medium'
                              }`}
                            >
                              {conv.participant.fullName}
                            </p>
                          </div>
                          <p
                            className={`truncate text-xs ${
                              hasUnread
                                ? 'font-medium text-slate-900 dark:text-slate-100'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {conv.lastMessage
                              ? isMessageSentByUser(conv.lastMessage, user?.id)
                                ? `You: ${conv.lastMessage.message}`
                                : conv.lastMessage.message
                              : `@${conv.participant.username}`}
                          </p>
                        </div>
                        {hasUnread && (
                          <span
                            aria-label={`${conv.unreadCount} unread messages`}
                            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-rose-600 to-red-600 px-1.5 text-[11px] font-bold text-white shadow-sm"
                          >
                            {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                          </span>
                        )}
                      </Link>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
