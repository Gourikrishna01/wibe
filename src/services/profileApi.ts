import type {
  AuthUser,
  DiscoverResponse,
  DiscoverUser,
  ProfileResponse,
  UpdateProfilePayload,
} from '../types/auth'
import { httpClient } from './httpClient'

export async function fetchMyProfile(): Promise<AuthUser> {
  const response = await httpClient.get<ProfileResponse>('/api/profile/me')
  return response.data.profile
}

export async function updateMyProfile(
  payload: UpdateProfilePayload,
  avatarFile?: File | null,
): Promise<AuthUser> {
  if (avatarFile) {
    const formData = new FormData()
    formData.append('fullName', payload.fullName)
    formData.append('username', payload.username)
    formData.append('dateOfBirth', payload.dateOfBirth ?? '')
    formData.append('gender', payload.gender ?? '')
    formData.append('location', payload.location ?? '')
    formData.append('bio', payload.bio ?? '')
    formData.append('interests', JSON.stringify(payload.interests))
    formData.append('avatar', avatarFile)

    const response = await httpClient.put<ProfileResponse>(
      '/api/profile/me',
      formData,
      {
        headers: {
          'Content-Type': undefined,
        },
      },
    )
    return response.data.profile
  }

  const response = await httpClient.put<ProfileResponse>(
    '/api/profile/me',
    payload,
  )
  return response.data.profile
}

export async function uploadProfileAvatar(file: File): Promise<AuthUser> {
  const formData = new FormData()
  formData.append('avatar', file)

  const response = await httpClient.post<ProfileResponse>(
    '/api/profile/me/avatar',
    formData,
    {
      headers: {
        'Content-Type': undefined,
      },
    },
  )
  return response.data.profile
}

export async function fetchDiscoverPeople(): Promise<DiscoverUser[]> {
  const response = await httpClient.get<DiscoverResponse>('/api/profile/discover')
  return response.data.users
}
