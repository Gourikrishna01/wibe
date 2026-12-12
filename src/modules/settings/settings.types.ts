import { HttpError } from '../../utils/httpError'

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

export interface UserSettingsPayload {
  account: AccountSettingsInfo
  privacy: PrivacySettingsInfo
  notifications: NotificationSettingsInfo
}

export class SettingsValidationError extends HttpError {
  constructor(message: string) {
    super(message, 400)
    this.name = 'SettingsValidationError'
  }
}

export class SettingsUnauthorizedError extends HttpError {
  constructor(message: string) {
    super(message, 401)
    this.name = 'SettingsUnauthorizedError'
  }
}

export class SettingsNotFoundError extends HttpError {
  constructor(message: string) {
    super(message, 404)
    this.name = 'SettingsNotFoundError'
  }
}

export class SettingsConflictError extends HttpError {
  constructor(message: string) {
    super(message, 409)
    this.name = 'SettingsConflictError'
  }
}
