import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { MessageBubbleList } from '../components/MessageBubbleList'
import { UserAvatar } from '../components/UserAvatar'
import { setActiveOpenSenderId } from '../features/messaging/activeConversationTracker'
import { formatConversationTime } from '../features/messaging/formatTime'
import { isMessageSentByUser } from '../features/messaging/messageOwnership'
import { useAuth } from '../hooks/useAuth'
import { useCall } from '../hooks/useCall'
import { useNotifications } from '../hooks/useNotifications'
import { useSocket } from '../hooks/useSocket'
import { useUserNotifications } from '../hooks/useUserNotifications'
import {
  fetchConversationMessages,
  fetchConversations,
  markConversationAsRead,
  sendConversationMessageRest,
} from '../services/chatApi'
import { extractApiErrorMessage } from '../services/httpClient'
import type {
  ChatMessage,
  ConversationItem,
  MessagesReadEvent,
} from '../types/chat'

function mergeMessageUnique(list: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (list.some((item) => item.id === incoming.id)) {
    return list.map((item) => (item.id === incoming.id ? incoming : item))
  }
  return [...list, incoming]
}

export function MessagesPage() {
  const { user } = useAuth()
  const { socket, isConnected: socketConnected } = useSocket()
  const { startCall, callUiState } = useCall()
  const { notifyError } = useNotifications()
  const { unreadMessageCount, reloadNotifications } = useUserNotifications()
  const [searchParams, setSearchParams] = useSearchParams()

  const selectedConversationId = searchParams.get('conversationId')

  const [conversations, setConversations] = useState<ConversationItem[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [highlightedUnreadIds, setHighlightedUnreadIds] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [isLoadingConversations, setIsLoadingConversations] = useState(true)
  const [isLoadingMessages, setIsLoadingMessages] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [conversationsError, setConversationsError] = useState<string | null>(null)
  const [messagesError, setMessagesError] = useState<string | null>(null)

  const selectedIdRef = useRef<string | null>(selectedConversationId)
  const conversationsRef = useRef<ConversationItem[]>(conversations)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    selectedIdRef.current = selectedConversationId
  }, [selectedConversationId])

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId],
  )

  const localUnreadTotal = useMemo(
    () => conversations.reduce((sum, conv) => sum + conv.unreadCount, 0),
    [conversations],
  )
  const totalUnreadMessages = isLoadingConversations
    ? unreadMessageCount
    : localUnreadTotal

  useEffect(() => {
    setActiveOpenSenderId(activeConversation?.participant.id ?? null)
    return () => {
      setActiveOpenSenderId(null)
    }
  }, [activeConversation?.participant.id])

  const refreshConversations = useCallback(() => {
    fetchConversations()
      .then((list) => {
        const activeId = selectedIdRef.current
        setConversations(
          list.map((conv) =>
            conv.id === activeId ? { ...conv, unreadCount: 0 } : conv,
          ),
        )
        setConversationsError(null)
      })
      .catch((err: unknown) => {
        setConversationsError(
          extractApiErrorMessage(err, 'Unable to load your conversations.'),
        )
      })
      .finally(() => {
        setIsLoadingConversations(false)
      })
  }, [])

  useEffect(() => {
    let active = true

    fetchConversations()
      .then((list) => {
        if (active) {
          const activeId = selectedIdRef.current
          setConversations(
            list.map((conv) =>
              conv.id === activeId ? { ...conv, unreadCount: 0 } : conv,
            ),
          )
          setConversationsError(null)
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setConversationsError(
            extractApiErrorMessage(err, 'Unable to load your conversations.'),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingConversations(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const markRead = useCallback(
    async (conversationId: string) => {
      setConversations((prev) =>
        prev.map((item) =>
          item.id === conversationId ? { ...item, unreadCount: 0 } : item,
        ),
      )

      if (socket?.connected) {
        socket.timeout(5000).emit(
          'mark_read',
          { conversationId },
          (err: Error | null, ack?: { status?: 'ok' | 'error' }) => {
            if (err || ack?.status !== 'ok') {
              void markConversationAsRead(conversationId)
                .then(() => {
                  void reloadNotifications()
                })
                .catch(() => {
                  // Non-fatal read sync error
                })
            }
          },
        )
        return
      }

      try {
        await markConversationAsRead(conversationId)
        void reloadNotifications()
      } catch {
        // Non-fatal read sync error
      }
    },
    [socket, reloadNotifications],
  )

  // Subscribe to real-time chat events on shared Socket.IO connection
  useEffect(() => {
    if (!socket || !user?.id) {
      return
    }

    if (selectedIdRef.current) {
      socket.emit('join_conversation', { conversationId: selectedIdRef.current })
    }

    const handleNewMessage = (incoming: ChatMessage) => {
      const activeId = selectedIdRef.current
      const isActiveConversation = activeId === incoming.conversationId
      const isIncomingToMe = !isMessageSentByUser(incoming, user.id)

      if (isActiveConversation) {
        setMessages((prev) => mergeMessageUnique(prev, incoming))
        if (isIncomingToMe) {
          void markRead(incoming.conversationId)
        }
      }

      if (!conversationsRef.current.some((c) => c.id === incoming.conversationId)) {
        refreshConversations()
        return
      }

      setConversations((prev) => {
        const updated = prev.map((c) => {
          if (c.id !== incoming.conversationId) {
            return c
          }
          const isDuplicateLast = c.lastMessage?.id === incoming.id
          const nextUnread = isActiveConversation
            ? 0
            : isIncomingToMe && !isDuplicateLast
              ? c.unreadCount + 1
              : c.unreadCount
          return {
            ...c,
            lastMessage: incoming,
            lastMessageAt: incoming.createdAt,
            unreadCount: nextUnread,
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
      if (selectedIdRef.current === event.conversationId) {
        const readSet = new Set(event.messageIds)
        setMessages((prev) =>
          prev.map((m) => (readSet.has(m.id) ? { ...m, isRead: true } : m)),
        )
      }

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== event.conversationId) {
            return c
          }
          const updatedLast =
            c.lastMessage && event.messageIds.includes(c.lastMessage.id)
              ? { ...c.lastMessage, isRead: true }
              : c.lastMessage
          return {
            ...c,
            lastMessage: updatedLast,
            unreadCount: event.readerId === user.id ? 0 : c.unreadCount,
          }
        }),
      )
    }

    const handlePresence = (event: { userId: string; isOnline: boolean }) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.participant.id === event.userId
            ? {
                ...c,
                participant: {
                  ...c.participant,
                  isOnline: event.isOnline,
                },
              }
            : c,
        ),
      )
    }

    const handleReconnect = () => {
      const activeId = selectedIdRef.current
      if (!activeId) {
        return
      }
      socket.emit('join_conversation', { conversationId: activeId })
      void markRead(activeId)
    }

    socket.on('connect', handleReconnect)
    socket.on('new_message', handleNewMessage)
    socket.on('messages_read', handleMessagesRead)
    socket.on('presence:update', handlePresence)

    return () => {
      socket.off('connect', handleReconnect)
      socket.off('new_message', handleNewMessage)
      socket.off('messages_read', handleMessagesRead)
      socket.off('presence:update', handlePresence)
    }
  }, [socket, user?.id, refreshConversations, markRead])

  // Fetch message history when selecting a conversation
  useEffect(() => {
    let active = true

    if (!selectedConversationId) {
      return
    }

    fetchConversationMessages(selectedConversationId)
      .then((history) => {
        if (!active) {
          return
        }
        const unreadIncomingIds = history
          .filter((m) => m.receiverId === user?.id && m.isRead === false)
          .map((m) => m.id)

        setMessages(history)
        setHighlightedUnreadIds(unreadIncomingIds)
        setMessagesError(null)
        socket?.emit('join_conversation', {
          conversationId: selectedConversationId,
        })

        const hasUnreadInList = conversationsRef.current.some(
          (c) => c.id === selectedConversationId && c.unreadCount > 0,
        )

        if (
          !conversationsRef.current.some(
            (c) => c.id === selectedConversationId,
          )
        ) {
          refreshConversations()
        }

        if (unreadIncomingIds.length > 0 || hasUnreadInList) {
          void markRead(selectedConversationId)
        } else {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === selectedConversationId ? { ...c, unreadCount: 0 } : c,
            ),
          )
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setMessagesError(
            extractApiErrorMessage(err, 'Unable to load message history.'),
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingMessages(false)
        }
      })

    return () => {
      active = false
      socket?.emit('leave_conversation', {
        conversationId: selectedConversationId,
      })
    }
  }, [selectedConversationId, socket, user?.id, markRead, refreshConversations])

  // Auto-scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const selectConversation = (conversationId: string) => {
    if (conversationId !== selectedConversationId) {
      setIsLoadingMessages(true)
      setMessages([])
      setHighlightedUnreadIds([])
      setMessagesError(null)
    }
    setSearchParams({ conversationId })
  }

  const clearSelectedConversation = () => {
    setIsLoadingMessages(false)
    setMessages([])
    setHighlightedUnreadIds([])
    setMessagesError(null)
    setSearchParams({})
  }

  const handleSendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedConversationId || isSending) {
      return
    }

    const trimmed = draft.trim()
    if (!trimmed) {
      return
    }

    setIsSending(true)
    setMessagesError(null)

    if (socket?.connected) {
      socket
        .timeout(10000)
        .emit(
          'send_message',
          {
            conversationId: selectedConversationId,
            message: trimmed,
            messageType: 'text',
          },
          (
            err: Error | null,
            ack?: { status: 'ok' | 'error'; message?: ChatMessage | string },
          ) => {
            setIsSending(false)
            if (err) {
              const timeoutMsg = 'Message send timed out. Please try again.'
              setMessagesError(timeoutMsg)
              notifyError(timeoutMsg)
              return
            }

            if (
              ack?.status === 'ok' &&
              ack.message &&
              typeof ack.message === 'object'
            ) {
              const saved = ack.message
              setMessages((prev) => mergeMessageUnique(prev, saved))
              setHighlightedUnreadIds([])
              setDraft('')
            } else {
              const errMsg =
                typeof ack?.message === 'string'
                  ? ack.message
                  : 'Failed to send message.'
              setMessagesError(errMsg)
              notifyError(errMsg)
            }
          },
        )
      return
    }

    // Fallback to authenticated REST endpoint if Socket.IO is temporarily reconnecting
    try {
      const saved = await sendConversationMessageRest(
        selectedConversationId,
        trimmed,
      )
      setMessages((prev) => mergeMessageUnique(prev, saved))
      setHighlightedUnreadIds([])
      setDraft('')
      setConversations((prev) => {
        const updated = prev.map((c) =>
          c.id === selectedConversationId
            ? { ...c, lastMessage: saved, lastMessageAt: saved.createdAt }
            : c,
        )
        return [...updated].sort(
          (a, b) =>
            new Date(b.lastMessageAt).getTime() -
            new Date(a.lastMessageAt).getTime(),
        )
      })
    } catch (err) {
      const errMsg = extractApiErrorMessage(err, 'Failed to send message.')
      setMessagesError(errMsg)
      notifyError(errMsg)
    } finally {
      setIsSending(false)
    }
  }

  return (
    <AppShell
      title="Messages"
      subtitle="Real-time one-to-one chat backed by PostgreSQL & Socket.IO"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {totalUnreadMessages > 0 && (
            <span
              aria-label={`${totalUnreadMessages} unread messages`}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-600 to-red-600 px-3 py-1 text-xs font-bold text-white shadow-sm"
            >
              {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages} unread
            </span>
          )}
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/85 px-3 py-1.5 text-xs text-slate-600 shadow-sm dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-300">
            <span
              className={`h-2 w-2 rounded-full ${
                socketConnected ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span>{socketConnected ? 'Live' : 'Connecting...'}</span>
          </div>
        </div>
      }
    >
      <div className="grid h-[calc(100svh-10.5rem)] min-h-[420px] overflow-hidden rounded-3xl border border-slate-200 bg-white/85 shadow-xl backdrop-blur-2xl sm:h-[calc(100svh-11rem)] sm:min-h-[500px] lg:grid-cols-12 dark:border-white/10 dark:bg-slate-900/75 dark:shadow-2xl">
        {/* Conversation List Pane */}
        <aside
          className={`min-h-0 min-w-0 flex-col border-slate-200 lg:col-span-4 lg:border-r dark:border-white/10 ${
            selectedConversationId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 dark:border-white/10">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Conversations
              </h2>
              {totalUnreadMessages > 0 && (
                <span
                  aria-label={`${totalUnreadMessages} unread messages in conversations`}
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-rose-600 to-red-600 px-1.5 text-[11px] font-bold text-white shadow-sm"
                >
                  {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
                </span>
              )}
            </div>
            <Link
              to="/discover"
              className="shrink-0 text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
            >
              + New chat
            </Link>
          </div>

          {conversationsError && (
            <div className="p-3">
              <AlertBanner variant="error" message={conversationsError} />
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2.5">
            {isLoadingConversations ? (
              <div className="flex items-center gap-2.5 p-4 text-sm text-slate-500 dark:text-slate-400">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
                <span>Loading conversations...</span>
              </div>
            ) : conversations.length === 0 ? (
              <div className="m-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50/75 p-6 text-center dark:border-white/15 dark:bg-slate-950/50">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No conversations yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Visit Discover People and click Message to start chatting.
                </p>
                <Link
                  to="/discover"
                  className="mt-4 inline-block rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Discover People
                </Link>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {conversations.map((conv) => {
                  const isSelected = conv.id === selectedConversationId
                  const hasUnread = conv.unreadCount > 0

                  return (
                    <li key={conv.id}>
                      <button
                        type="button"
                        onClick={() => selectConversation(conv.id)}
                        className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
                          isSelected
                            ? 'border-violet-400/50 bg-gradient-to-r from-violet-600/15 via-indigo-600/10 to-blue-600/10 ring-1 ring-violet-400/45 dark:border-violet-400/40 dark:from-violet-600/25 dark:via-indigo-600/20 dark:to-blue-600/15 dark:ring-violet-400/35'
                            : hasUnread
                              ? 'border-rose-300 bg-rose-50/85 shadow-sm hover:border-rose-400 hover:bg-rose-100/75 dark:border-rose-400/35 dark:bg-rose-500/12 dark:hover:border-rose-400/55 dark:hover:bg-rose-500/18'
                              : 'border-transparent hover:bg-slate-100/80 dark:hover:bg-white/5'
                        }`}
                      >
                        <UserAvatar
                          fullName={conv.participant.fullName}
                          profileImage={conv.participant.profileImage}
                          size="md"
                          showPresence
                          isOnline={Boolean(conv.participant.isOnline)}
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              {hasUnread && (
                                <span
                                  aria-hidden="true"
                                  className="h-2 w-2 shrink-0 rounded-full bg-rose-600 dark:bg-rose-400"
                                />
                              )}
                              <p
                                className={`truncate text-sm text-slate-900 dark:text-white ${
                                  hasUnread ? 'font-bold' : 'font-semibold'
                                }`}
                              >
                                {conv.participant.fullName}
                              </p>
                              {hasUnread && (
                                <span
                                  aria-label={`${conv.unreadCount} unread`}
                                  className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-rose-600 to-red-600 px-1.5 text-[11px] font-bold text-white shadow-sm ring-1 ring-rose-500/30"
                                >
                                  {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                              {formatConversationTime(conv.lastMessageAt)}
                            </span>
                          </div>

                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p
                              className={`truncate text-xs ${
                                hasUnread
                                  ? 'font-semibold text-slate-900 dark:text-slate-100'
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
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Active Chat Thread Pane */}
        <section
          className={`min-h-0 min-w-0 flex-col lg:col-span-8 ${
            selectedConversationId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedConversationId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600/15 to-blue-600/15 text-violet-600 ring-1 ring-violet-400/30 dark:from-violet-600/30 dark:to-blue-600/30 dark:text-violet-300">
                <svg
                  className="h-7 w-7"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                Select a conversation
              </h2>
              {totalUnreadMessages > 0 && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-300 dark:bg-rose-500/15 dark:text-rose-200 dark:ring-rose-400/35">
                  {totalUnreadMessages} unread {totalUnreadMessages === 1 ? 'message' : 'messages'} waiting
                </p>
              )}
              <p className="mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                Choose a conversation from the list or start a new one from
                Discover People to chat in real time.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 dark:border-white/10">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={clearSelectedConversation}
                    aria-label="Back to conversations"
                    className="rounded-xl border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 lg:hidden dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    ← Back
                  </button>

                  {activeConversation ? (
                    <>
                      <UserAvatar
                        fullName={activeConversation.participant.fullName}
                        profileImage={activeConversation.participant.profileImage}
                        size="sm"
                        showPresence
                        isOnline={Boolean(activeConversation.participant.isOnline)}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {activeConversation.participant.fullName}
                        </p>
                        <p className="flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          <span>@{activeConversation.participant.username}</span>
                          <span>·</span>
                          <span
                            className={
                              activeConversation.participant.isOnline
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : 'text-slate-400 dark:text-slate-500'
                            }
                          >
                            {activeConversation.participant.isOnline
                              ? 'Online'
                              : 'Offline'}
                          </span>
                        </p>
                      </div>
                    </>
                  ) : (
                    <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                      Conversation
                    </span>
                  )}
                </div>

                {activeConversation && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={callUiState !== 'idle'}
                      onClick={() =>
                        void startCall({
                          receiverId: activeConversation.participant.id,
                          conversationId: activeConversation.id,
                          callType: 'audio',
                          peerName: activeConversation.participant.fullName,
                        })
                      }
                      aria-label={`Audio call ${activeConversation.participant.fullName}`}
                      title="Audio Call"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:border-violet-400/40 dark:hover:bg-violet-500/15"
                    >
                      <svg
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                      </svg>
                      <span className="hidden sm:inline">Audio Call</span>
                    </button>

                    <button
                      type="button"
                      disabled={callUiState !== 'idle'}
                      onClick={() =>
                        void startCall({
                          receiverId: activeConversation.participant.id,
                          conversationId: activeConversation.id,
                          callType: 'video',
                          peerName: activeConversation.participant.fullName,
                        })
                      }
                      aria-label={`Video call ${activeConversation.participant.fullName}`}
                      title="Video Call"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600/90 to-blue-600/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:from-violet-500 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <svg
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <polygon points="23 7 16 12 23 17 23 7" />
                        <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                      </svg>
                      <span className="hidden sm:inline">Video Call</span>
                    </button>

                    <Link
                      to={`/users/${activeConversation.participant.id}`}
                      className="hidden rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 sm:inline-block dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      View Profile
                    </Link>
                  </div>
                )}
              </div>

              {/* Message History */}
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-5 sm:px-6">
                {messagesError && (
                  <AlertBanner variant="error" message={messagesError} />
                )}

                {isLoadingMessages ? (
                  <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
                    <span>Loading messages...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center">
                    <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/75 px-5 py-4 text-center text-sm text-slate-500 dark:border-white/15 dark:bg-slate-950/50 dark:text-slate-400">
                      No messages yet. Say hello to start the conversation!
                    </p>
                  </div>
                ) : (
                  <MessageBubbleList
                    messages={messages}
                    currentUserId={user?.id}
                    participant={activeConversation?.participant ?? null}
                    highlightedUnreadIds={highlightedUnreadIds}
                  />
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Composer */}
              <form
                onSubmit={handleSendMessage}
                className="border-t border-slate-200 bg-slate-50/90 p-3 sm:px-5 sm:py-4 dark:border-white/10 dark:bg-slate-950/50"
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="text"
                    value={draft}
                    disabled={isSending || isLoadingMessages}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Type a message..."
                    aria-label="Message input"
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 disabled:opacity-60 dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-white dark:placeholder-slate-500 dark:focus:border-violet-400 dark:focus:ring-violet-500/25"
                  />
                  <button
                    type="submit"
                    disabled={isSending || !draft.trim()}
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/60 transition hover:from-violet-500 hover:via-indigo-500 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:px-5"
                  >
                    {isSending && (
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    )}
                    <span>{isSending ? 'Sending...' : 'Send'}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </AppShell>
  )
}
