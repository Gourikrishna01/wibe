import { HttpError } from '../../utils/httpError'
import { createAndEmitNotification } from '../notifications/notification.service'
import {
  findDiscoverableUsers,
  findUserById,
  findUserByUsername,
  updateUserProfileImageRecord,
  updateUserProfileRecord,
} from '../users/user.repository'
import {
  UserConflictError,
  UserValidationError,
  type DiscoverUser,
  type PublicUser,
  type UpdateUserProfileInput,
} from '../users/user.types'
import { removeManagedAvatar, saveAvatarBuffer } from './avatarStorage'

const USERNAME_REGEX = /^[a-zA-Z0-9_.]+$/
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const ALLOWED_GENDERS = new Set([
  'Female',
  'Male',
  'Non-binary',
  'Other',
  'Prefer not to say',
])

function validateOptionalString(
  value: string | null | undefined,
  maxLength: number,
  fieldName: string,
  fallback: string | null,
): string | null {
  if (value === undefined) {
    return fallback
  }
  if (value === null) {
    return null
  }
  if (typeof value !== 'string') {
    throw new UserValidationError(`${fieldName} must be a string`)
  }
  const trimmed = value.trim()
  if (trimmed.length === 0) {
    return null
  }
  if (trimmed.length > maxLength) {
    throw new UserValidationError(`${fieldName} must be at most ${maxLength} characters`)
  }
  return trimmed
}

function validateDateOfBirth(
  value: string | null | undefined,
  fallback: string | null,
): string | null {
  if (value === undefined) {
    return fallback
  }
  if (value === null) {
    return null
  }
  if (typeof value !== 'string') {
    throw new UserValidationError('dateOfBirth must be a string in YYYY-MM-DD format')
  }

  const trimmed = value.trim()
  if (trimmed.length === 0) {
    return null
  }
  if (!DATE_REGEX.test(trimmed)) {
    throw new UserValidationError('dateOfBirth must use YYYY-MM-DD format')
  }

  const [yearStr, monthStr, dayStr] = trimmed.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)

  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new UserValidationError('dateOfBirth is not a valid calendar date')
  }

  const now = new Date()
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const minUtc = Date.UTC(1900, 0, 1)

  if (parsed.getTime() < minUtc || parsed.getTime() > todayUtc) {
    throw new UserValidationError('dateOfBirth must be between 1900-01-01 and today')
  }

  return trimmed
}

function validateGender(
  value: string | null | undefined,
  fallback: string | null,
): string | null {
  const normalized = validateOptionalString(value, 40, 'gender', fallback)
  if (normalized === null) {
    return null
  }

  if (!ALLOWED_GENDERS.has(normalized)) {
    throw new UserValidationError(
      'gender must be one of: Female, Male, Non-binary, Other, Prefer not to say',
    )
  }

  return normalized
}

function validateInterests(
  value: string[] | string | undefined,
  fallback: string[],
): string[] {
  if (value === undefined) {
    return fallback
  }

  let rawList: unknown[]
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) {
      return []
    }
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown
        if (!Array.isArray(parsed)) {
          throw new UserValidationError('interests must be an array of strings')
        }
        rawList = parsed
      } catch (err) {
        if (err instanceof UserValidationError) {
          throw err
        }
        throw new UserValidationError('interests must be a valid array of strings')
      }
    } else {
      rawList = trimmed.split(',')
    }
  } else if (Array.isArray(value)) {
    rawList = value
  } else {
    throw new UserValidationError('interests must be an array of strings')
  }

  const seen = new Set<string>()
  const normalized: string[] = []

  for (const item of rawList) {
    if (typeof item !== 'string') {
      throw new UserValidationError('Each interest must be a string')
    }
    const clean = item.trim()
    if (!clean) {
      continue
    }
    if (clean.length > 40) {
      throw new UserValidationError('Each interest must be at most 40 characters')
    }
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      normalized.push(clean)
    }
  }

  if (normalized.length > 20) {
    throw new UserValidationError('You can select at most 20 interests')
  }

  return normalized
}

function validateProfileImageValue(
  value: string | null | undefined,
  fallback: string | null,
): string | null {
  if (value === undefined) {
    return fallback
  }
  if (value === null) {
    return null
  }
  if (typeof value !== 'string') {
    throw new UserValidationError('profileImage must be a string')
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  if (trimmed.length > 2048) {
    throw new UserValidationError('profileImage URL is too long')
  }

  const isManagedLocal =
    trimmed.startsWith('/uploads/avatars/') && !/[\\]|\.\./.test(trimmed)
  const isHttpUrl = /^https?:\/\/.+/i.test(trimmed)
  if (!isManagedLocal && !isHttpUrl) {
    throw new UserValidationError('profileImage must be an uploaded avatar or valid HTTP(S) URL')
  }

  return trimmed
}

export async function getMyProfile(userId: string): Promise<PublicUser> {
  const profile = await findUserById(userId)
  if (!profile) {
    throw new HttpError('User profile not found', 404)
  }
  return profile
}

export async function updateMyProfile(
  userId: string,
  input: UpdateUserProfileInput,
  uploadedFile?: Express.Multer.File,
): Promise<PublicUser> {
  const existing = await findUserById(userId)
  if (!existing) {
    throw new HttpError('User profile not found', 404)
  }

  let fullName = existing.fullName
  if (input.fullName !== undefined) {
    if (typeof input.fullName !== 'string') {
      throw new UserValidationError('fullName must be a string')
    }
    const trimmed = input.fullName.trim()
    if (trimmed.length < 1 || trimmed.length > 120) {
      throw new UserValidationError('fullName must be between 1 and 120 characters')
    }
    fullName = trimmed
  }

  let username = existing.username
  if (input.username !== undefined) {
    if (typeof input.username !== 'string') {
      throw new UserValidationError('username must be a string')
    }
    const trimmed = input.username.trim().toLowerCase()
    if (trimmed.length < 3 || trimmed.length > 50 || !USERNAME_REGEX.test(trimmed)) {
      throw new UserValidationError(
        'username must be 3-50 characters using letters, numbers, underscores, or periods',
      )
    }
    if (trimmed !== existing.username) {
      const taken = await findUserByUsername(trimmed)
      if (taken && taken.id !== userId) {
        throw new UserConflictError('Username is already taken')
      }
    }
    username = trimmed
  }

  const dateOfBirth = validateDateOfBirth(input.dateOfBirth, existing.dateOfBirth)
  const gender = validateGender(input.gender, existing.gender)
  const location = validateOptionalString(input.location, 120, 'location', existing.location)
  const bio = validateOptionalString(input.bio, 500, 'bio', existing.bio)
  const interests = validateInterests(input.interests, existing.interests)

  let nextProfileImage = validateProfileImageValue(input.profileImage, existing.profileImage)
  let savedAvatarPath: string | null = null

  if (uploadedFile) {
    savedAvatarPath = await saveAvatarBuffer(uploadedFile)
    nextProfileImage = savedAvatarPath
  }

  try {
    const updated = await updateUserProfileRecord(userId, {
      fullName,
      username,
      dateOfBirth,
      gender,
      location,
      bio,
      interests,
      profileImage: nextProfileImage,
    })

    if (!updated) {
      throw new HttpError('User profile not found', 404)
    }

    if (existing.profileImage && existing.profileImage !== nextProfileImage) {
      await removeManagedAvatar(existing.profileImage)
    }

    try {
      await createAndEmitNotification({
        userId,
        senderId: null,
        type: 'profile_updated',
        title: 'Profile updated',
        message: 'Your profile information was saved successfully.',
      })
    } catch {
      // Non-fatal notification error
    }

    return updated
  } catch (err) {
    if (savedAvatarPath) {
      await removeManagedAvatar(savedAvatarPath)
    }
    throw err
  }
}

export async function uploadMyAvatar(
  userId: string,
  file: Express.Multer.File | undefined,
): Promise<PublicUser> {
  if (!file) {
    throw new UserValidationError('Please select an image file to upload')
  }

  const existing = await findUserById(userId)
  if (!existing) {
    throw new HttpError('User profile not found', 404)
  }

  const savedAvatarPath = await saveAvatarBuffer(file)

  try {
    const updated = await updateUserProfileImageRecord(userId, savedAvatarPath)
    if (!updated) {
      throw new HttpError('User profile not found', 404)
    }

    if (existing.profileImage && existing.profileImage !== savedAvatarPath) {
      await removeManagedAvatar(existing.profileImage)
    }

    return updated
  } catch (err) {
    await removeManagedAvatar(savedAvatarPath)
    throw err
  }
}

export async function getDiscoverPeople(userId: string): Promise<DiscoverUser[]> {
  return findDiscoverableUsers(userId, undefined, 12)
}
