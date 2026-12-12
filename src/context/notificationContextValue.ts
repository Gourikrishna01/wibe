import { createContext } from 'react'

export type NotificationKind = 'success' | 'error' | 'info'

export interface NotificationItem {
  id: string
  kind: NotificationKind
  message: string
}

export interface NotificationContextValue {
  notifications: NotificationItem[]
  notifySuccess: (message: string) => void
  notifyError: (message: string) => void
  notifyInfo: (message: string) => void
  dismissNotification: (id: string) => void
}

export const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined,
)
