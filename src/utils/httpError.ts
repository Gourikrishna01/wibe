import type { Response } from 'express'
import { DbConfigError, sanitizeDbError } from '../config/db'

export class HttpError extends Error {
  readonly statusCode: number

  constructor(message: string, statusCode: number) {
    super(message)
    this.name = 'HttpError'
    this.statusCode = statusCode
  }
}

/**
 * Sends sanitized JSON error responses without leaking secrets or stack traces.
 */
export function handleRouteError(err: unknown, res: Response, context: string): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      status: 'error',
      message: err.message,
    })
    return
  }

  if (err instanceof DbConfigError) {
    const safe = sanitizeDbError(err)
    console.error(`[${context}] ${safe.message}`)
    res.status(503).json({
      status: 'error',
      message: safe.message,
    })
    return
  }

  const safe = sanitizeDbError(err)
  if (safe.code) {
    console.error(`[${context}] Database error (${safe.code}): ${safe.message}`)
    res.status(503).json({
      status: 'error',
      message: safe.message,
    })
    return
  }

  console.error(`[${context}] Unexpected error`)
  res.status(500).json({
    status: 'error',
    message: 'Internal server error',
  })
}
