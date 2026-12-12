import cors from 'cors'
import express from 'express'
import { env } from './config/env'
import { errorHandler } from './middleware/errorHandler'
import { notFound } from './middleware/notFound'
import { apiRateLimiter } from './middleware/rateLimit'
import { UPLOADS_ROOT_DIR } from './modules/profile/avatarStorage'
import { apiRouter } from './routes'

export function parseAllowedOrigins(rawOrigin: string): string[] {
  return rawOrigin
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0 && origin !== '*')
}

const allowedOrigins = parseAllowedOrigins(env.clientOrigin)

if (env.nodeEnv === 'production' && allowedOrigins.length === 0) {
  console.warn(
    '[cors] Warning: CLIENT_ORIGIN is not set in production; browser requests from external origins will be rejected.',
  )
}

export const app = express()

app.disable('x-powered-by')
app.set('trust proxy', env.trustProxy)

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self)')
  next()
})

app.use(
  cors({
    origin: (requestOrigin, callback) => {
      if (!requestOrigin) {
        callback(null, true)
        return
      }
      const normalized = requestOrigin.replace(/\/+$/, '')
      if (allowedOrigins.includes(normalized)) {
        callback(null, true)
        return
      }
      callback(null, false)
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }),
)

app.use(express.json({ limit: '100kb' }))
app.use(
  '/uploads',
  express.static(UPLOADS_ROOT_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "default-src 'none'")
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    },
  }),
)
app.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'wibesocial-server',
    health: '/api/health',
    dbHealth: '/api/health/db',
  })
})
app.use('/api', apiRateLimiter, apiRouter)
app.use(notFound)
app.use(errorHandler)
