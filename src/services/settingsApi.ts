import type { AuthUser } from '../types/auth'
import type {
  ChangePasswordPayload,
  DeleteAccountPayload,
  NotificationSettingsInfo,
  SettingsResponse,
  UserSettings,
  WhoCanMessage,
} from '../types/settings'
import { httpClient } from './httpClient'

export async function fetchSettings(): Promise<UserSettings> {
  const response = await httpClient.get<SettingsResponse>('/api/settings')
  return response.data.settings
}

export async function saveSettings(payload: {
  fullName: string
  username: string
  email: string
  showOnlineStatus: boolean
  whoCanMessage: WhoCanMessage
  messageNotifications: boolean
  incomingCallNotifications: boolean
  missedCallNotifications: boolean
}): Promise<{ settings: UserSettings; user?: AuthUser }> {
  const response = await httpClient.put<SettingsResponse>(
    '/api/settings',
    payload,
  )
  return {
    settings: response.data.settings,
    user: response.data.user,
  }
}

export async function savePrivacySettings(payload: {
  showOnlineStatus: boolean
  whoCanMessage: WhoCanMessage
}): Promise<UserSettings> {
  const response = await httpClient.put<SettingsResponse>(
    '/api/settings/privacy',
    payload,
  )
  return response.data.settings
}

export async function saveNotificationSettings(
  payload: NotificationSettingsInfo,
): Promise<UserSettings> {
  const response = await httpClient.put<SettingsResponse>(
    '/api/settings/notifications',
    payload,
  )
  return response.data.settings
}

export async function changeUserPassword(
  payload: ChangePasswordPayload,
): Promise<string> {
  const response = await httpClient.put<{ status: 'ok'; message: string }>(
    '/api/settings/change-password',
    payload,
  )
  return response.data.message
}

export async function blockUser(identifier: string): Promise<UserSettings> {
  const response = await httpClient.post<SettingsResponse>(
    '/api/settings/blocked-users',
    { username: identifier },
  )
  return response.data.settings
}

export async function blockUserById(userId: string): Promise<UserSettings> {
  const response = await httpClient.post<SettingsResponse>(
    '/api/settings/blocked-users',
    { userId },
  )
  return response.data.settings
}

export async function unblockUser(blockedUserId: string): Promise<UserSettings> {
  const response = await httpClient.delete<SettingsResponse>(
    `/api/settings/blocked-users/${blockedUserId}`,
  )
  return response.data.settings
}

export async function deleteUserAccount(
  payload: DeleteAccountPayload,
): Promise<void> {
  await httpClient.delete('/api/account', {
    data: payload,
  })
}
