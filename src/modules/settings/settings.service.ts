import { hashPassword, verifyPassword } from '../auth/password'
import {
  emitPresenceUpdate,
  getChatIo,
  isUserConnected,
} from '../messaging/presenceRegistry'
import { removeManagedAvatar } from '../profile/avatarStorage'
import {
  findUserByEmail,
  findUserById,
  findUserByUsername,
} from '../users/user.repository'
import type { PublicUser } from '../users/user.types'
import {
  blockUserRecord,
  deleteUserAccountRecord,
  ensureAndGetRawSettings,
  findBlockedUsers,
  findUserAuthDataById,
  replaceBlockedUsersRecord,
  unblockUserRecord,
  updateAccountRecord,
  updateNotificationSettingsRecord,
  updatePrivacySettingsRecord,
  updateUserPasswordHash,
} from './settings.repository'
import {
  SettingsConflictError,
  SettingsNotFoundError,
  SettingsUnauthorizedError,
  SettingsValidationError,
  type UserSettingsPayload,
  type WhoCanMessage,
} from './settings.types'

const USERNAME_REGEX = /^[a-zA-Z0-9_.]+$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const WHO_CAN_MESSAGE_VALUES = new Set<WhoCanMessage>([
  'everyone',
  'connections',
  'nobody',
])

export async function getMySettings(userId: string): Promise<UserSettingsPayload> {
  const user = await findUserById(userId)
  if (!user) {
    throw new SettingsNotFoundError('User account not found')
  }

  const [rawSettings, blockedUsers] = await Promise.all([
    ensureAndGetRawSettings(userId),
    findBlockedUsers(userId),
  ])

  return {
    account: {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      email: user.email,
    },
    privacy: {
      showOnlineStatus: rawSettings.privacy.showOnlineStatus,
      whoCanMessage: rawSettings.privacy.whoCanMessage,
      blockedUsers,
    },
    notifications: rawSettings.notifications,
  }
}

export async function updateMySettings(
  userId: string,
  input: {
    fullName?: string
    username?: string
    email?: string
    showOnlineStatus?: boolean
    whoCanMessage?: WhoCanMessage
    messageNotifications?: boolean
    incomingCallNotifications?: boolean
    missedCallNotifications?: boolean
  },
): Promise<{ settings: UserSettingsPayload; user: PublicUser }> {
  const existingUser = await findUserById(userId)
  if (!existingUser) {
    throw new SettingsNotFoundError('User account not found')
  }

  let nextFullName = existingUser.fullName
  if (input.fullName !== undefined) {
    if (typeof input.fullName !== 'string') {
      throw new SettingsValidationError('fullName must be a string')
    }
    const trimmed = input.fullName.trim()
    if (trimmed.length < 1 || trimmed.length > 120) {
      throw new SettingsValidationError('fullName must be between 1 and 120 characters')
    }
    nextFullName = trimmed
  }

  let nextUsername = existingUser.username
  if (input.username !== undefined) {
    if (typeof input.username !== 'string') {
      throw new SettingsValidationError('username must be a string')
    }
    const trimmed = input.username.trim().toLowerCase()
    if (trimmed.length < 3 || trimmed.length > 50 || !USERNAME_REGEX.test(trimmed)) {
      throw new SettingsValidationError(
        'username must be 3-50 characters using letters, numbers, underscores, or periods',
      )
    }
    if (trimmed !== existingUser.username) {
      const taken = await findUserByUsername(trimmed)
      if (taken && taken.id !== userId) {
        throw new SettingsConflictError('Username is already taken')
      }
    }
    nextUsername = trimmed
  }

  let nextEmail = existingUser.email
  if (input.email !== undefined) {
    if (typeof input.email !== 'string') {
      throw new SettingsValidationError('email must be a string')
    }
    const trimmed = input.email.trim().toLowerCase()
    if (trimmed.length > 255 || !EMAIL_REGEX.test(trimmed)) {
      throw new SettingsValidationError('A valid email address is required')
    }
    if (trimmed !== existingUser.email) {
      const taken = await findUserByEmail(trimmed)
      if (taken && taken.id !== userId) {
        throw new SettingsConflictError('Email is already registered')
      }
    }
    nextEmail = trimmed
  }

  await updateAccountRecord(userId, {
    fullName: nextFullName,
    username: nextUsername,
    email: nextEmail,
  })

  if (input.showOnlineStatus !== undefined || input.whoCanMessage !== undefined) {
    await updatePrivacySettings(userId, {
      showOnlineStatus: input.showOnlineStatus,
      whoCanMessage: input.whoCanMessage,
    })
  }

  if (
    input.messageNotifications !== undefined ||
    input.incomingCallNotifications !== undefined ||
    input.missedCallNotifications !== undefined
  ) {
    await updateNotificationSettings(userId, {
      messageNotifications: input.messageNotifications,
      incomingCallNotifications: input.incomingCallNotifications,
      missedCallNotifications: input.missedCallNotifications,
    })
  }

  const [settings, updatedUser] = await Promise.all([
    getMySettings(userId),
    findUserById(userId),
  ])

  if (!updatedUser) {
    throw new SettingsNotFoundError('User account not found')
  }

  return { settings, user: updatedUser }
}

export async function updatePrivacySettings(
  userId: string,
  input: {
    showOnlineStatus?: boolean
    whoCanMessage?: WhoCanMessage
    blockedUserIds?: string[]
  },
): Promise<UserSettingsPayload> {
  const current = await ensureAndGetRawSettings(userId)

  let showOnlineStatus = current.privacy.showOnlineStatus
  if (input.showOnlineStatus !== undefined) {
    if (typeof input.showOnlineStatus !== 'boolean') {
      throw new SettingsValidationError('showOnlineStatus must be a boolean')
    }
    showOnlineStatus = input.showOnlineStatus
  }

  let whoCanMessage = current.privacy.whoCanMessage
  if (input.whoCanMessage !== undefined) {
    if (!WHO_CAN_MESSAGE_VALUES.has(input.whoCanMessage)) {
      throw new SettingsValidationError(
        'whoCanMessage must be one of: everyone, connections, nobody',
      )
    }
    whoCanMessage = input.whoCanMessage
  }

  await updatePrivacySettingsRecord(userId, { showOnlineStatus, whoCanMessage })
  if (input.showOnlineStatus !== undefined) {
    emitPresenceUpdate(userId, showOnlineStatus && isUserConnected(userId))
  }

  if (input.blockedUserIds !== undefined) {
    if (!Array.isArray(input.blockedUserIds)) {
      throw new SettingsValidationError('blockedUserIds must be an array')
    }
    const cleanIds = Array.from(
      new Set(
        input.blockedUserIds
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => id.length > 0 && id !== userId),
      ),
    )
    for (const id of cleanIds) {
      if (!UUID_REGEX.test(id)) {
        throw new SettingsValidationError('Invalid blocked user id format')
      }
    }
    await replaceBlockedUsersRecord(userId, cleanIds)
  }

  return getMySettings(userId)
}

export async function updateNotificationSettings(
  userId: string,
  input: {
    messageNotifications?: boolean
    incomingCallNotifications?: boolean
    missedCallNotifications?: boolean
  },
): Promise<UserSettingsPayload> {
  const current = await ensureAndGetRawSettings(userId)

  const readBool = (val: boolean | undefined, fallback: boolean, name: string): boolean => {
    if (val === undefined) {
      return fallback
    }
    if (typeof val !== 'boolean') {
      throw new SettingsValidationError(`${name} must be a boolean`)
    }
    return val
  }

  const next = {
    messageNotifications: readBool(
      input.messageNotifications,
      current.notifications.messageNotifications,
      'messageNotifications',
    ),
    incomingCallNotifications: readBool(
      input.incomingCallNotifications,
      current.notifications.incomingCallNotifications,
      'incomingCallNotifications',
    ),
    missedCallNotifications: readBool(
      input.missedCallNotifications,
      current.notifications.missedCallNotifications,
      'missedCallNotifications',
    ),
  }

  await updateNotificationSettingsRecord(userId, next)
  return getMySettings(userId)
}

export async function changeMyPassword(
  userId: string,
  input: {
    currentPassword: string
    newPassword: string
    confirmPassword?: string
  },
): Promise<void> {
  if (typeof input.currentPassword !== 'string' || input.currentPassword.length === 0) {
    throw new SettingsValidationError('Current password is required')
  }

  if (
    typeof input.newPassword !== 'string' ||
    input.newPassword.length < 8 ||
    input.newPassword.length > 128
  ) {
    throw new SettingsValidationError('New password must be between 8 and 128 characters')
  }

  if (
    input.confirmPassword !== undefined &&
    input.newPassword !== input.confirmPassword
  ) {
    throw new SettingsValidationError('New password and confirmation do not match')
  }

  if (input.currentPassword === input.newPassword) {
    throw new SettingsValidationError(
      'New password must be different from your current password',
    )
  }

  const authData = await findUserAuthDataById(userId)
  if (!authData) {
    throw new SettingsNotFoundError('User account not found')
  }

  const matches = await verifyPassword(input.currentPassword, authData.passwordHash)
  if (!matches) {
    throw new SettingsUnauthorizedError('Current password is incorrect')
  }

  const newHash = await hashPassword(input.newPassword)
  await updateUserPasswordHash(userId, newHash)
}

export async function blockUser(
  userId: string,
  targetIdentifier: string,
): Promise<UserSettingsPayload> {
  const clean = typeof targetIdentifier === 'string' ? targetIdentifier.trim() : ''
  if (!clean) {
    throw new SettingsValidationError('User id or username is required')
  }

  const targetUser = UUID_REGEX.test(clean)
    ? await findUserById(clean)
    : await findUserByUsername(clean.replace(/^@/, '').toLowerCase())

  if (!targetUser) {
    throw new SettingsNotFoundError('User not found')
  }

  if (targetUser.id === userId) {
    throw new SettingsValidationError('You cannot block yourself')
  }

  await blockUserRecord(userId, targetUser.id)
  return getMySettings(userId)
}

export async function unblockUser(
  userId: string,
  rawTargetId: string,
): Promise<UserSettingsPayload> {
  const targetId = typeof rawTargetId === 'string' ? rawTargetId.trim() : ''
  if (!UUID_REGEX.test(targetId)) {
    throw new SettingsValidationError('Invalid user id format')
  }

  await unblockUserRecord(userId, targetId)
  return getMySettings(userId)
}

export async function deleteMyAccount(
  userId: string,
  input: { password: string; confirmation: string },
): Promise<void> {
  const confirmation =
    typeof input.confirmation === 'string' ? input.confirmation.trim() : ''
  if (confirmation !== 'DELETE') {
    throw new SettingsValidationError('Please confirm account deletion by typing DELETE')
  }

  if (typeof input.password !== 'string' || input.password.length === 0) {
    throw new SettingsValidationError('Current password is required to delete your account')
  }

  const authData = await findUserAuthDataById(userId)
  if (!authData) {
    throw new SettingsNotFoundError('User account not found')
  }

  const passwordValid = await verifyPassword(input.password, authData.passwordHash)
  if (!passwordValid) {
    throw new SettingsUnauthorizedError('Incorrect password')
  }

  const io = getChatIo()
  if (io) {
    io.in(`user:${userId}`).disconnectSockets(true)
  }

  const deleted = await deleteUserAccountRecord(userId)
  if (!deleted) {
    throw new SettingsNotFoundError('User account not found')
  }

  await removeManagedAvatar(deleted.profileImage)
}
