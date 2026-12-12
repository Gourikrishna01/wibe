import type { RequestHandler } from 'express'

interface RateLimitEntry {
  count: number
  resetAt: number
}

export interface RateLimiterOptions {
  windowMs: number
  max: number
  message: string
  keyPrefix?: string
}

const activeStores: Map<string, RateLimitEntry>[] = []

/**
 * Resets all in-memory rate-limit counters (intended for isolated test runs).
 */
export function resetRateLimiters(): void {
  for (const store of activeStores) {
    store.clear()
  }
}

/**
 * Creates a fixed-window IP rate limiter middleware that responds with HTTP 429 and RateLimit headers.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const store = new Map<string, RateLimitEntry>()
  activeStores.push(store)

  const cleanupIntervalMs = Math.max(Math.min(options.windowMs, 60_000), 1_000)
  const timer = setInterval(() => {
    const now = Date.now()
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(key)
      }
    }
  }, cleanupIntervalMs)
  timer.unref()

  return (req, res, next) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown'
    const key = `${options.keyPrefix ?? 'global'}:${clientIp}`
    const now = Date.now()

    let entry = store.get(key)
    if (!entry || entry.resetAt <= now) {
      entry = {
        count: 0,
        resetAt: now + options.windowMs,
      }
      store.set(key, entry)
    }

    entry.count += 1
    const remaining = Math.max(0, options.max - entry.count)
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000))

    res.setHeader('RateLimit-Limit', String(options.max))
    res.setHeader('RateLimit-Remaining', String(remaining))
    res.setHeader('RateLimit-Reset', String(resetSeconds))

    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(resetSeconds))
      res.status(429).json({
        status: 'error',
        message: options.message,
      })
      return
    }

    next()
  }
}

export const apiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyPrefix: 'api',
  message: 'Too many API requests from this IP. Please try again later.',
})

export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please wait before trying again.',
})
