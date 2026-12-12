import http from 'node:http'
import { app } from './app'
import { closeDbPool, isDbConfigured, sanitizeDbError } from './config/db'
import { env } from './config/env'
import { runMigrations } from './db/migrate'
import { initChatSocket } from './modules/messaging/chat.socket'

const server = http.createServer(app)
const io = initChatSocket(server)

async function startServer(): Promise<void> {
  if (isDbConfigured()) {
    try {
      await runMigrations()
    } catch (err) {
      const safe = sanitizeDbError(err)
      console.error(
        safe.code
          ? `[startup] Automatic migration failed (${safe.code}): ${safe.message}`
          : `[startup] Automatic migration failed: ${safe.message}`,
      )
    }
  } else {
    console.warn(
      '[startup] Database is not configured yet (set DATABASE_URL); skipping automatic migrations.',
    )
  }

  server.listen(env.port, () => {
    console.log(`Server listening on port ${env.port} (${env.nodeEnv})`)
  })
}

void startServer()

let shuttingDown = false

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return
  }
  shuttingDown = true
  console.log(`[server] Received ${signal}, shutting down gracefully...`)

  await new Promise<void>((resolve) => {
    io.close(() => {
      server.close(() => resolve())
    })
  })
  await closeDbPool()
  process.exit(0)
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM')
})

process.on('SIGINT', () => {
  void shutdown('SIGINT')
})
