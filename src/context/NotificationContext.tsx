import { useCallback, useMemo, useState, type ReactNode } from 'react'
import {
  NotificationContext,
  type NotificationItem,
  type NotificationKind,
} from './notificationContextValue'

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([])

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const pushNotification = useCallback(
    (kind: NotificationKind, message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      setNotifications((prev) => [...prev.slice(-3), { id, kind, message }])

      window.setTimeout(() => {
        dismissNotification(id)
      }, 4500)
    },
    [dismissNotification],
  )

  const notifySuccess = useCallback(
    (message: string) => pushNotification('success', message),
    [pushNotification],
  )

  const notifyError = useCallback(
    (message: string) => pushNotification('error', message),
    [pushNotification],
  )

  const notifyInfo = useCallback(
    (message: string) => pushNotification('info', message),
    [pushNotification],
  )

  const value = useMemo(
    () => ({
      notifications,
      notifySuccess,
      notifyError,
      notifyInfo,
      dismissNotification,
    }),
    [notifications, notifySuccess, notifyError, notifyInfo, dismissNotification],
  )

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  )
}
