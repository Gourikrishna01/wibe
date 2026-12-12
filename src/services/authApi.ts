import type {
  LoginPayload,
  LoginResponse,
  MeResponse,
  RegisterPayload,
  RegisterResponse,
} from '../types/auth'
import { httpClient } from './httpClient'

export async function registerAccount(
  payload: RegisterPayload,
): Promise<RegisterResponse> {
  const response = await httpClient.post<RegisterResponse>(
    '/api/auth/register',
    payload,
  )
  return response.data
}

export async function loginAccount(payload: LoginPayload): Promise<LoginResponse> {
  const response = await httpClient.post<LoginResponse>('/api/auth/login', payload)
  return response.data
}

export async function fetchCurrentUser(): Promise<MeResponse> {
  const response = await httpClient.get<MeResponse>('/api/auth/me')
  return response.data
}
