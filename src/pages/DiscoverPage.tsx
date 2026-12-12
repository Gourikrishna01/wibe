import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { UserAvatar } from '../components/UserAvatar'
import { useNotifications } from '../hooks/useNotifications'
import { useSocket } from '../hooks/useSocket'
import { startOrGetConversation } from '../services/chatApi'
import { extractApiErrorMessage } from '../services/httpClient'
import { fetchUsers } from '../services/usersApi'
import type { DiscoverUser } from '../types/auth'

export function DiscoverPage() {
  const navigate = useNavigate()
  const { notifyError } = useNotifications()
  const { socket } = useSocket()

  const [users, setUsers] = useState<DiscoverUser[]>([])
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [startingChatUserId, setStartingChatUserId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  // Debounce search input so typing queries GET /api/users?search=...
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActiveSearch(searchInput.trim())
    }, 300)

    return () => {
      window.clearTimeout(timer)
    }
  }, [searchInput])

  useEffect(() => {
    let active = true

    async function loadUsers() {
      setIsLoading(true)
      setError(null)
      try {
        const list = await fetchUsers(activeSearch)
        if (active) {
          setUsers(list)
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load members.'))
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadUsers()

    return () => {
      active = false
    }
  }, [activeSearch, reloadTick])

  useEffect(() => {
    if (!socket) {
      return
    }

    const handlePresence = (event: { userId: string; isOnline: boolean }) => {
      setUsers((prev) =>
        prev.map((person) =>
          person.id === event.userId
            ? { ...person, isOnline: event.isOnline }
            : person,
        ),
      )
    }

    socket.on('presence:update', handlePresence)
    return () => {
      socket.off('presence:update', handlePresence)
    }
  }, [socket])

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setActiveSearch(searchInput.trim())
  }

  const handleClearSearch = useCallback(() => {
    setSearchInput('')
    setActiveSearch('')
  }, [])

  const handleMessageClick = async (person: DiscoverUser) => {
    setStartingChatUserId(person.id)
    try {
      const conversation = await startOrGetConversation(person.id)
      navigate(`/messages?conversationId=${conversation.id}`)
    } catch (err) {
      notifyError(
        extractApiErrorMessage(err, `Unable to open conversation with ${person.fullName}.`),
      )
    } finally {
      setStartingChatUserId(null)
    }
  }

  return (
    <AppShell
      title="Discover People"
      subtitle="Find and explore real members registered on WibeSocial"
    >
      <div className="space-y-6">
        {/* Search Bar */}
        <section className="rounded-3xl border border-slate-200 bg-white/85 p-4 shadow-sm backdrop-blur-xl sm:p-5 dark:border-white/10 dark:bg-slate-900/75">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </div>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search people by name or username..."
                aria-label="Search people by name or username"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder-slate-400 transition outline-none hover:border-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700/80 dark:bg-slate-950/75 dark:text-white dark:placeholder-slate-500 dark:hover:border-slate-600 dark:focus:border-violet-400 dark:focus:ring-violet-500/25"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 transition hover:text-slate-700 dark:hover:text-white"
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition hover:from-violet-500 hover:via-indigo-500 hover:to-blue-500 dark:shadow-indigo-950/50"
              >
                Search
              </button>
              {!isLoading && !error && (
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {users.length} {users.length === 1 ? 'person' : 'people'}
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Error State */}
        {error && (
          <div className="space-y-3">
            <AlertBanner variant="error" message={error} />
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              Try again
            </button>
          </div>
        )}

        {/* Loading State */}
        {isLoading ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
              <span>
                {activeSearch
                  ? `Searching for "${activeSearch}"...`
                  : 'Loading members...'}
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-56 animate-pulse rounded-3xl border border-slate-200 bg-white/80 p-5 dark:border-white/10 dark:bg-slate-900/60"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="h-12 w-12 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                  </div>
                  <div className="mt-5 space-y-2">
                    <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : !error && users.length === 0 ? (
          /* Empty State */
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 p-10 text-center dark:border-white/15 dark:bg-slate-900/60">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {activeSearch
                ? `No users found matching "${activeSearch}"`
                : 'No other members have joined yet'}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {activeSearch
                ? 'Try a different name or username, or clear the search filter to browse everyone.'
                : 'When additional users register on WibeSocial, their profile cards will appear here.'}
            </p>
            {activeSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-5 rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-medium text-violet-700 transition hover:bg-violet-100 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          /* User Profile Cards */
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {users.map((person) => (
              <article
                key={person.id}
                className="flex min-w-0 flex-col justify-between rounded-3xl border border-slate-200 bg-white/85 p-5 shadow-md backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-violet-900/10 dark:border-white/10 dark:bg-slate-900/75 dark:shadow-xl dark:hover:border-violet-400/35 dark:hover:shadow-violet-950/30"
              >
                <div>
                  <div className="flex items-center gap-3.5">
                    <UserAvatar
                      fullName={person.fullName}
                      profileImage={person.profileImage}
                      size="md"
                      showPresence
                      isOnline={Boolean(person.isOnline)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                          {person.fullName}
                        </h2>
                        {person.isOnline && (
                          <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                            Online
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        @{person.username}
                        {person.location ? ` · ${person.location}` : ''}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3.5 line-clamp-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {person.bio || 'No bio added yet.'}
                  </p>

                  {person.interests.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {person.interests.slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-medium text-violet-700 dark:border-violet-400/25 dark:bg-violet-500/10 dark:text-violet-200"
                        >
                          {tag}
                        </span>
                      ))}
                      {person.interests.length > 4 && (
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                          +{person.interests.length - 4}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-4 dark:border-white/10">
                  <Link
                    to={`/users/${person.id}`}
                    className="min-w-[110px] flex-1 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-center text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:border-violet-400/40 dark:hover:bg-violet-500/15"
                  >
                    View Profile
                  </Link>
                  <button
                    type="button"
                    disabled={startingChatUserId === person.id}
                    onClick={() => void handleMessageClick(person)}
                    className="min-w-[110px] flex-1 rounded-xl bg-gradient-to-r from-violet-600/90 to-blue-600/90 px-3.5 py-2 text-xs font-semibold text-white transition hover:from-violet-500 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {startingChatUserId === person.id ? 'Opening...' : 'Message'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
