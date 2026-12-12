import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getActiveOpenSenderId } from '../features/messaging/activeConversationTracker'
import { useAuth } from '../hooks/useAuth'
import { useNotifications } from '../hooks/useNotifications'
import { useSocket } from '../hooks/useSocket'
import { fetchMissedCallCount, markMissedCallsRead } from '../services/callsApi'
import { fetchUnreadMessagesCount } from '../services/chatApi'
import { extractApiErrorMessage } from '../services/httpClient'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationsApi'
import type { UserNotification } from '../types/notifications'
import { UserNotificationsContext } from './userNotificationsContextValue'

export function UserNotificationsProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth()
  const { socket } = useSocket()
  const { notifyInfo } = useNotifications()

  const [notifications, setNotifications] = useState<UserNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [unreadMessageCount, setUnreadMessageCount] = useState(0)
  const [unreadMissedCallCount, setUnreadMissedCallCount] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toastedIdsRef = useRef<Set<string>>(new Set())

  const reloadNotifications = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
      return
    }
    try {
      const [res, msgUnread, missedCallsUnread] = await Promise.all([
        fetchNotifications(),
        fetchUnreadMessagesCount(),
        fetchMissedCallCount(),
      ])
      setNotifications(res.notifications)
      setUnreadCount(res.unreadCount)
      setUnreadMessageCount(msgUnread)
      setUnreadMissedCallCount(missedCallsUnread)
      setError(null)
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load notifications.'))
    } finally {
      setIsLoading(false)
    }
  }, [isAuthenticated, user?.id])

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      return
    }

    let active = true

    Promise.all([
      fetchNotifications(),
      fetchUnreadMessagesCount(),
      fetchMissedCallCount(),
    ])
      .then(([res, msgUnread, missedCallsUnread]) => {
        if (active) {
          setNotifications(res.notifications)
          setUnreadCount(res.unreadCount)
          setUnreadMessageCount(msgUnread)
          setUnreadMissedCallCount(missedCallsUnread)
          setError(null)
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load notifications.'))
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
  }, [isAuthenticated, user?.id])

  useEffect(() => {
    if (!socket || !user?.id) {
      return
    }

    const handleNewNotification = (payload: {
      notification: UserNotification
      unreadCount?: number
    }) => {
      const item = payload.notification
      setNotifications((prev) => {
        if (prev.some((n) => n.id === item.id)) {
          return prev
        }
        return [item, ...prev]
      })

      if (typeof payload.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount)
      }

      if (!toastedIdsRef.current.has(item.id)) {
        toastedIdsRef.current.add(item.id)
        if (
          item.type === 'new_message' &&
          item.senderId !== getActiveOpenSenderId()
        ) {
          notifyInfo(`${item.title}: ${item.message}`)
        } else if (item.type === 'missed_call') {
          notifyInfo(`${item.title}: ${item.message}`)
        }
      }
    }

    const handleUnreadCount = (payload: { unreadCount?: number }) => {
      if (typeof payload.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount)
      }
    }

    const handleMarkedRead = (payload: {
      notificationIds?: string[]
      unreadCount?: number
    }) => {
      if (Array.isArray(payload.notificationIds) && payload.notificationIds.length > 0) {
        const readSet = new Set(payload.notificationIds)
        setNotifications((prev) =>
          prev.map((n) => (readSet.has(n.id) ? { ...n, isRead: true } : n)),
        )
      }
      if (typeof payload.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount)
      }
    }

    const handleChatUnreadCount = (payload: { unreadCount?: number }) => {
      if (typeof payload.unreadCount === 'number') {
        setUnreadMessageCount(payload.unreadCount)
      }
    }

    const handleMissedCallCount = (payload: { unreadCount?: number }) => {
      if (typeof payload.unreadCount === 'number') {
        setUnreadMissedCallCount(payload.unreadCount)
      }
    }

    const handleReconnect = () => {
      Promise.all([
        fetchNotifications(),
        fetchUnreadMessagesCount(),
        fetchMissedCallCount(),
      ])
        .then(([res, msgUnread, missedCallsUnread]) => {
          setNotifications(res.notifications)
          setUnreadCount(res.unreadCount)
          setUnreadMessageCount(msgUnread)
          setUnreadMissedCallCount(missedCallsUnread)
          setError(null)
        })
        .catch(() => {})
    }

    if (socket.connected) {
      handleReconnect()
    }

    socket.on('connect', handleReconnect)
    socket.on('notification:new', handleNewNotification)
    socket.on('notification:unread_count', handleUnreadCount)
    socket.on('notification:marked_read', handleMarkedRead)
    socket.on('chat:unread_count', handleChatUnreadCount)
    socket.on('calls:missed_count', handleMissedCallCount)

    return () => {
      socket.off('connect', handleReconnect)
      socket.off('notification:new', handleNewNotification)
      socket.off('notification:unread_count', handleUnreadCount)
      socket.off('notification:marked_read', handleMarkedRead)
      socket.off('chat:unread_count', handleChatUnreadCount)
      socket.off('calls:missed_count', handleMissedCallCount)
    }
  }, [socket, user?.id, notifyInfo])

  const markAsRead = useCallback(async (notificationId: string) => {
    const res = await markNotificationRead(notificationId)
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n)),
    )
    setUnreadCount(res.unreadCount)
  }, [])

  const markAllAsRead = useCallback(async () => {
    const res = await markAllNotificationsRead()
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
    setUnreadCount(res.unreadCount)
  }, [])

  const markMissedCallsAsRead = useCallback(async () => {
    const res = await markMissedCallsRead()
    setUnreadMissedCallCount(res.unreadCount)
  }, [])

  const value = useMemo(
    () => ({
      notifications: isAuthenticated ? notifications : [],
      unreadCount: isAuthenticated ? unreadCount : 0,
      unreadMessageCount: isAuthenticated ? unreadMessageCount : 0,
      unreadMissedCallCount: isAuthenticated ? unreadMissedCallCount : 0,
      isLoading,
      error: isAuthenticated ? error : null,
      reloadNotifications,
      markAsRead,
      markAllAsRead,
      markMissedCallsAsRead,
    }),
    [
      isAuthenticated,
      notifications,
      unreadCount,
      unreadMessageCount,
      unreadMissedCallCount,
      isLoading,
      error,
      reloadNotifications,
      markAsRead,
      markAllAsRead,
      markMissedCallsAsRead,
    ],
  )

  return (
    <UserNotificationsContext.Provider value={value}>
      {children}
    </UserNotificationsContext.Provider>
  )
}
