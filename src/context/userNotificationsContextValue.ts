import { createContext } from 'react'
import type { UserNotification } from '../types/notifications'

export interface UserNotificationsContextValue {
  notifications: UserNotification[]
  unreadCount: number
  unreadMessageCount: number
  unreadMissedCallCount: number
  isLoading: boolean
  error: string | null
  reloadNotifications: () => Promise<void>
  markAsRead: (notificationId: string) => Promise<void>
  markAllAsRead: () => Promise<void>
  markMissedCallsAsRead: () => Promise<void>
}

export const UserNotificationsContext = createContext<
  UserNotificationsContextValue | undefined
>(undefined)
