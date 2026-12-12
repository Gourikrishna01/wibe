import { useContext } from 'react'
import {
  UserNotificationsContext,
  type UserNotificationsContextValue,
} from '../context/userNotificationsContextValue'

export function useUserNotifications(): UserNotificationsContextValue {
  const context = useContext(UserNotificationsContext)
  if (!context) {
    throw new Error(
      'useUserNotifications must be used within UserNotificationsProvider',
    )
  }
  return context
}
