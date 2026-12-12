import type {
  CallHistoryResponse,
  CallRecord,
  IceServersResponse,
  MarkMissedCallsReadResponse,
  MissedCallCountResponse,
} from '../types/calls'
import { httpClient } from './httpClient'

export async function fetchCallHistory(limit = 50): Promise<CallRecord[]> {
  const response = await httpClient.get<CallHistoryResponse>(
    '/api/calls/history',
    {
      params: { limit },
    },
  )
  return response.data.calls
}

export async function fetchMissedCallCount(): Promise<number> {
  const response = await httpClient.get<MissedCallCountResponse>(
    '/api/calls/missed/count',
  )
  return response.data.unreadCount
}

export async function markMissedCallsRead(): Promise<MarkMissedCallsReadResponse> {
  const response = await httpClient.put<MarkMissedCallsReadResponse>(
    '/api/calls/missed/read',
  )
  return response.data
}

export async function fetchIceServers(): Promise<RTCIceServer[]> {
  const response = await httpClient.get<IceServersResponse>(
    '/api/calls/ice-servers',
  )
  return response.data.iceServers
}
