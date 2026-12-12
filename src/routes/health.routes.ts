import { Router } from 'express'
import { sanitizeDbError, testDatabaseConnection } from '../config/db'

export const healthRouter = Router()

healthRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'wibesocial-server',
    timestamp: new Date().toISOString(),
  })
})

healthRouter.get('/health/db', async (_req, res) => {
  try {
    const db = await testDatabaseConnection()
    res.json({
      status: 'ok',
      service: 'wibesocial-server',
      database: db.database,
      timestamp: db.timestamp,
    })
  } catch (err) {
    const safe = sanitizeDbError(err)
    console.error(
      safe.code
        ? `[health/db] Database check failed (${safe.code}): ${safe.message}`
        : `[health/db] Database check failed: ${safe.message}`,
    )
    res.status(503).json({
      status: 'error',
      service: 'wibesocial-server',
      message: safe.message,
    })
  }
})
