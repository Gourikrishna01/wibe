import { HttpError } from '../../utils/httpError'

export interface PublicUser {
  id: string
  fullName: string
  username: string
  email: string
  profileImage: string | null
  dateOfBirth: string | null
  gender: string | null
  location: string | null
  bio: string | null
  interests: string[]
  createdAt: string
  updatedAt: string
}

export interface UserWithPassword extends PublicUser {
  passwordHash: string
}

export interface DiscoverUser {
  id: string
  fullName: string
  username: string
  profileImage: string | null
  gender: string | null
  location: string | null
  bio: string | null
  interests: string[]
  createdAt: string
  isOnline: boolean
}

export interface CreateUserInput {
  fullName: string
  username: string
  email: string
  password: string
  profileImage?: string | null
  bio?: string | null
}

export interface CreateUserRecord {
  fullName: string
  username: string
  email: string
  passwordHash: string
  profileImage: string | null
  bio: string | null
}

export interface UpdateUserProfileInput {
  fullName?: string
  username?: string
  dateOfBirth?: string | null
  gender?: string | null
  location?: string | null
  bio?: string | null
  interests?: string[] | string
  profileImage?: string | null
}

export interface UpdateUserProfileRecord {
  fullName: string
  username: string
  dateOfBirth: string | null
  gender: string | null
  location: string | null
  bio: string | null
  interests: string[]
  profileImage: string | null
}

export class UserError extends HttpError {
  constructor(message: string, statusCode: number) {
    super(message, statusCode)
    this.name = 'UserError'
  }
}

export class UserValidationError extends UserError {
  constructor(message: string) {
    super(message, 400)
    this.name = 'UserValidationError'
  }
}

export class UserConflictError extends UserError {
  constructor(message: string) {
    super(message, 409)
    this.name = 'UserConflictError'
  }
}
