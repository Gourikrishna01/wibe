import type { AuthUser } from './auth'

export type WhoCanMessage = 'everyone' | 'connections' | 'nobody'

export interface BlockedUserItem {
  id: string
  fullName: string
  username: string
  profileImage: string | null
  blockedAt: string
}

export interface AccountSettingsInfo {
  id: string
  fullName: string
  username: string
  email: string
}

export interface PrivacySettingsInfo {
  showOnlineStatus: boolean
  whoCanMessage: WhoCanMessage
  blockedUsers: BlockedUserItem[]
}

export interface NotificationSettingsInfo {
  messageNotifications: boolean
  incomingCallNotifications: boolean
  missedCallNotifications: boolean
}

export interface UserSettings {
  account: AccountSettingsInfo
  privacy: PrivacySettingsInfo
  notifications: NotificationSettingsInfo
}

export interface SettingsResponse {
  status: 'ok'
  message?: string
  settings: UserSettings
  user?: AuthUser
}

export interface ChangePasswordPayload {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

export interface DeleteAccountPayload {
  password: string
  confirmation: string
}
