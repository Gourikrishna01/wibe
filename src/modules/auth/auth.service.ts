import { hashPassword, verifyPassword } from './password'
import { createAndEmitNotification } from '../notifications/notification.service'
import {
  createUserRecord,
  findUserByEmail,
  findUserByUsername,
  findUserWithPasswordByEmail,
} from '../users/user.repository'
import { getUserById, validateCreateUserInput } from '../users/user.service'
import {
  UserConflictError,
  UserValidationError,
  type CreateUserInput,
  type PublicUser,
} from '../users/user.types'
import { AuthUnauthorizedError, signAuthToken } from './jwt'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface LoginInput {
  email: string
  password: string
}

export interface LoginResult {
  token: string
  user: PublicUser
}

export async function registerUser(input: CreateUserInput): Promise<PublicUser> {
  const validated = validateCreateUserInput(input)

  const existingEmail = await findUserByEmail(validated.email)
  if (existingEmail) {
    throw new UserConflictError('Email is already registered')
  }

  const existingUsername = await findUserByUsername(validated.username)
  if (existingUsername) {
    throw new UserConflictError('Username is already taken')
  }

  const passwordHash = await hashPassword(validated.password)

  const created = await createUserRecord({
    fullName: validated.fullName,
    username: validated.username,
    email: validated.email,
    passwordHash,
    profileImage: validated.profileImage,
    bio: validated.bio,
  })

  try {
    await createAndEmitNotification({
      userId: created.id,
      senderId: null,
      type: 'account_welcome',
      title: 'Welcome to WibeSocial',
      message:
        'Your account is ready. Complete your profile and discover people to connect with.',
      entityId: created.id,
    })
  } catch {
    // Non-fatal notification creation failure
  }

  return created
}

export async function loginUser(input: LoginInput): Promise<LoginResult> {
  if (typeof input.email !== 'string') {
    throw new UserValidationError('email is required')
  }
  const email = input.email.trim().toLowerCase()
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new UserValidationError('A valid email address is required')
  }

  if (typeof input.password !== 'string' || input.password.length === 0) {
    throw new UserValidationError('password is required')
  }

  const userWithPassword = await findUserWithPasswordByEmail(email)
  if (!userWithPassword) {
    throw new AuthUnauthorizedError('Invalid email or password')
  }

  const isPasswordValid = await verifyPassword(input.password, userWithPassword.passwordHash)
  if (!isPasswordValid) {
    throw new AuthUnauthorizedError('Invalid email or password')
  }

  const { passwordHash: _passwordHash, ...user } = userWithPassword
  const token = signAuthToken({
    userId: user.id,
    username: user.username,
    email: user.email,
  })

  return { token, user }
}

export async function getAuthenticatedUser(userId: string): Promise<PublicUser | null> {
  return getUserById(userId)
}
