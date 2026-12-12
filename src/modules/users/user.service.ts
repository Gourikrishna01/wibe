import { hashPassword } from '../auth/password'
import {
  createUserRecord,
  findDiscoverableUsers,
  findPublicProfileById,
  findUserByEmail,
  findUserById,
  findUserByUsername,
} from './user.repository'
import {
  UserValidationError,
  type CreateUserInput,
  type DiscoverUser,
  type PublicUser,
} from './user.types'

const USERNAME_REGEX = /^[a-zA-Z0-9_.]+$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeOptionalText(
  value: string | null | undefined,
  maxLength: number,
  fieldName: string,
): string | null {
  if (value === undefined || value === null) {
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

export function validateCreateUserInput(input: CreateUserInput): {
  fullName: string
  username: string
  email: string
  password: string
  profileImage: string | null
  bio: string | null
} {
  if (typeof input.fullName !== 'string') {
    throw new UserValidationError('fullName is required')
  }
  const fullName = input.fullName.trim()
  if (fullName.length < 1 || fullName.length > 120) {
    throw new UserValidationError('fullName must be between 1 and 120 characters')
  }

  if (typeof input.username !== 'string') {
    throw new UserValidationError('username is required')
  }
  const username = input.username.trim().toLowerCase()
  if (username.length < 3 || username.length > 50 || !USERNAME_REGEX.test(username)) {
    throw new UserValidationError(
      'username must be 3-50 characters using letters, numbers, underscores, or periods',
    )
  }

  if (typeof input.email !== 'string') {
    throw new UserValidationError('email is required')
  }
  const email = input.email.trim().toLowerCase()
  if (email.length > 255 || !EMAIL_REGEX.test(email)) {
    throw new UserValidationError('A valid email address is required')
  }

  if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128) {
    throw new UserValidationError('password must be between 8 and 128 characters')
  }

  const profileImage = normalizeOptionalText(input.profileImage, 2048, 'profileImage')
  const bio = normalizeOptionalText(input.bio, 500, 'bio')

  return {
    fullName,
    username,
    email,
    password: input.password,
    profileImage,
    bio,
  }
}

export async function createUser(input: CreateUserInput): Promise<PublicUser> {
  const validated = validateCreateUserInput(input)
  const passwordHash = await hashPassword(validated.password)

  return createUserRecord({
    fullName: validated.fullName,
    username: validated.username,
    email: validated.email,
    passwordHash,
    profileImage: validated.profileImage,
    bio: validated.bio,
  })
}

export async function getUserById(id: string): Promise<PublicUser | null> {
  const trimmed = id.trim()
  if (!trimmed) {
    throw new UserValidationError('User id is required')
  }
  return findUserById(trimmed)
}

export async function getUserByUsername(username: string): Promise<PublicUser | null> {
  const trimmed = username.trim().toLowerCase()
  if (!trimmed || trimmed.length > 50 || !USERNAME_REGEX.test(trimmed)) {
    throw new UserValidationError('Invalid username format')
  }
  return findUserByUsername(trimmed)
}

export async function getUserByEmail(email: string): Promise<PublicUser | null> {
  const trimmed = email.trim().toLowerCase()
  if (!trimmed) {
    throw new UserValidationError('Email is required')
  }
  return findUserByEmail(trimmed)
}

export async function listDiscoverUsers(
  excludeUserId: string,
  search?: string,
): Promise<DiscoverUser[]> {
  const normalizedSearch = typeof search === 'string' ? search.trim().slice(0, 100) : undefined
  return findDiscoverableUsers(excludeUserId, normalizedSearch, 50)
}

export async function getPublicUserById(id: string): Promise<DiscoverUser | null> {
  const trimmed = id.trim()
  if (!trimmed) {
    throw new UserValidationError('User id is required')
  }
  return findPublicProfileById(trimmed)
}
