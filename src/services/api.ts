import type { HealthResponse } from '../types/health'

const apiUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiUrl}/api/health`)

  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`)
  }

  return (await response.json()) as HealthResponse
}
