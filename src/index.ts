import http from 'node:http'
import { app } from './app'
import { closeDbPool } from './config/db'
import { env } from './config/env'
import { initChatSocket } from './modules/messaging/chat.socket'

const server = http.createServer(app)
const io = initChatSocket(server)

server.listen(env.port, () => {
  console.log(`Server listening on port ${env.port} (${env.nodeEnv})`)
})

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
