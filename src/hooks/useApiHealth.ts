import { useEffect, useState } from 'react'
import { getHealth } from '../services/api'
import type { HealthResponse } from '../types/health'

type HealthState =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ok'; data: HealthResponse; error: null }
  | { status: 'error'; data: null; error: string }

export function useApiHealth(): HealthState {
  const [state, setState] = useState<HealthState>({
    status: 'loading',
    data: null,
    error: null,
  })

  useEffect(() => {
    let active = true

    getHealth()
      .then((data) => {
        if (active) {
          setState({ status: 'ok', data, error: null })
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return
        }

        const message =
          error instanceof Error ? error.message : 'Unable to reach the API'
        setState({ status: 'error', data: null, error: message })
      })

    return () => {
      active = false
    }
  }, [])

  return state
}
