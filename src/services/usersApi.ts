import type {
  DiscoverUser,
  PublicUserResponse,
  UsersListResponse,
} from '../types/auth'
import { httpClient } from './httpClient'

export async function fetchUsers(search?: string): Promise<DiscoverUser[]> {
  const trimmed = search?.trim()
  const response = await httpClient.get<UsersListResponse>('/api/users', {
    params: trimmed ? { search: trimmed } : undefined,
  })
  return response.data.users
}

export async function fetchPublicUserById(userId: string): Promise<DiscoverUser> {
  const response = await httpClient.get<PublicUserResponse>(`/api/users/${userId}`)
  return response.data.user
}
