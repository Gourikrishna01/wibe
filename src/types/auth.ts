export interface AuthUser {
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
  isOnline?: boolean
}

export interface UsersListResponse {
  status: 'ok'
  users: DiscoverUser[]
  total: number
}

export interface PublicUserResponse {
  status: 'ok'
  user: DiscoverUser
}

export interface UpdateProfilePayload {
  fullName: string
  username: string
  dateOfBirth: string | null
  gender: string | null
  location: string | null
  bio: string | null
  interests: string[]
  profileImage?: string | null
}

export interface ProfileResponse {
  status: 'ok'
  message?: string
  profile: AuthUser
}

export interface DiscoverResponse {
  status: 'ok'
  users: DiscoverUser[]
}

export interface RegisterPayload {
  full_name: string
  username: string
  email: string
  password: string
}

export interface LoginPayload {
  email: string
  password: string
}

export interface RegisterResponse {
  status: 'ok'
  message: string
  user: AuthUser
}

export interface LoginResponse {
  status: 'ok'
  token: string
  user: AuthUser
}

export interface MeResponse {
  status: 'ok'
  user: AuthUser
}

export interface ApiErrorResponse {
  status: 'error'
  message: string
}
