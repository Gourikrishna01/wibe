import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { UserAvatar } from '../components/UserAvatar'
import { useCall } from '../hooks/useCall'
import { useNotifications } from '../hooks/useNotifications'
import { useSocket } from '../hooks/useSocket'
import { startOrGetConversation } from '../services/chatApi'
import { extractApiErrorMessage } from '../services/httpClient'
import { blockUserById } from '../services/settingsApi'
import { fetchPublicUserById } from '../services/usersApi'
import type { DiscoverUser } from '../types/auth'

export function UserProfileViewPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { notifyError, notifySuccess } = useNotifications()
  const { startCall, callUiState } = useCall()
  const { socket } = useSocket()

  const [person, setPerson] = useState<DiscoverUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isOpeningChat, setIsOpeningChat] = useState(false)
  const [startingCallType, setStartingCallType] = useState<'audio' | 'video' | null>(null)
  const [isBlocking, setIsBlocking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!socket) {
      return
    }

    const handlePresence = (event: { userId: string; isOnline: boolean }) => {
      setPerson((prev) =>
        prev && prev.id === event.userId
          ? { ...prev, isOnline: event.isOnline }
          : prev,
      )
    }

    socket.on('presence:update', handlePresence)
    return () => {
      socket.off('presence:update', handlePresence)
    }
  }, [socket])

  useEffect(() => {
    let active = true

    async function loadUser() {
      if (!id) {
        setError('User ID is missing.')
        setIsLoading(false)
        return
      }

      setIsLoading(true)
      setError(null)
      try {
        const profile = await fetchPublicUserById(id)
        if (active) {
          setPerson(profile)
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load user profile.'))
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadUser()

    return () => {
      active = false
    }
  }, [id])

  const handleStartDirectCall = async (callType: 'audio' | 'video') => {
    if (!person || startingCallType || callUiState !== 'idle') {
      return
    }
    setStartingCallType(callType)
    try {
      const conversation = await startOrGetConversation(person.id)
      await startCall({
        receiverId: person.id,
        conversationId: conversation.id,
        callType,
        peerName: person.fullName,
      })
    } catch (err) {
      notifyError(
        extractApiErrorMessage(err, `Unable to start ${callType} call.`),
      )
    } finally {
      setStartingCallType(null)
    }
  }

  return (
    <AppShell
      title={person ? person.fullName : 'Member Profile'}
      subtitle={person ? `@${person.username}` : 'Public member details'}
      actions={
        <Link
          to="/discover"
          className="rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-100 sm:text-sm dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          ← Back to Discover
        </Link>
      }
    >
      <div className="space-y-6">
        {error && <AlertBanner variant="error" message={error} />}

        {isLoading ? (
          <div className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white/85 p-8 text-sm text-slate-600 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:text-slate-300">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
            <span>Loading member profile...</span>
          </div>
        ) : person ? (
          <section className="rounded-3xl border border-slate-200 bg-white/90 p-6 shadow-xl backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75 dark:shadow-2xl">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
                <UserAvatar
                  fullName={person.fullName}
                  profileImage={person.profileImage}
                  size="xl"
                  showPresence
                  isOnline={Boolean(person.isOnline)}
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="truncate text-2xl font-bold text-slate-900 dark:text-white">
                      {person.fullName}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        person.isOnline
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          person.isOnline ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-slate-400 dark:bg-slate-500'
                        }`}
                      />
                      {person.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                    @{person.username}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                    {person.location && (
                      <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 dark:border-white/10 dark:bg-white/5">
                        {person.location}
                      </span>
                    )}
                    {person.gender && (
                      <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 dark:border-white/10 dark:bg-white/5">
                        {person.gender}
                      </span>
                    )}
                    <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 dark:border-white/10 dark:bg-white/5">
                      Joined {new Date(person.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isOpeningChat}
                  onClick={async () => {
                    setIsOpeningChat(true)
                    try {
                      const conversation = await startOrGetConversation(person.id)
                      navigate(`/messages?conversationId=${conversation.id}`)
                    } catch (err) {
                      notifyError(
                        extractApiErrorMessage(err, 'Unable to start conversation.'),
                      )
                    } finally {
                      setIsOpeningChat(false)
                    }
                  }}
                  className="rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition hover:from-violet-500 hover:via-indigo-500 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-60 dark:shadow-indigo-950/60"
                >
                  {isOpeningChat ? 'Opening...' : 'Message'}
                </button>
                <button
                  type="button"
                  disabled={startingCallType !== null || callUiState !== 'idle'}
                  onClick={() => void handleStartDirectCall('audio')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:border-violet-400/40 dark:hover:bg-violet-500/15"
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
                  <span>
                    {startingCallType === 'audio' ? 'Calling...' : 'Audio Call'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={startingCallType !== null || callUiState !== 'idle'}
                  onClick={() => void handleStartDirectCall('video')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-100 dark:hover:bg-indigo-500/25"
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                  </svg>
                  <span>
                    {startingCallType === 'video' ? 'Calling...' : 'Video Call'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isBlocking}
                  onClick={async () => {
                    setIsBlocking(true)
                    try {
                      await blockUserById(person.id)
                      notifySuccess(`${person.fullName} has been blocked.`)
                      navigate('/discover', { replace: true })
                    } catch (err) {
                      notifyError(
                        extractApiErrorMessage(err, 'Unable to block user.'),
                      )
                    } finally {
                      setIsBlocking(false)
                    }
                  }}
                  className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 dark:border-rose-400/35 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20"
                >
                  {isBlocking ? 'Blocking...' : 'Block User'}
                </button>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Bio</p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {person.bio || 'This member has not added a bio yet.'}
              </p>
            </div>

            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Interests</p>
              {person.interests.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {person.interests.map((interest) => (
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
                  No interests listed yet.
                </p>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </AppShell>
  )
}
