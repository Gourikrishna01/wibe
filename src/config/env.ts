import dotenv from 'dotenv'

dotenv.config()

function read(name: string, fallback = ''): string {
  const value = process.env[name]
  return value === undefined || value === '' ? fallback : value
}

function readList(name: string, fallback: string[]): string[] {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') {
    return fallback
  }
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

const port = Number(read('PORT', '5000'))

if (!Number.isInteger(port) || port <= 0) {
  throw new Error('PORT must be a positive integer')
}

const dbPort = Number(read('DB_PORT', '5432'))

if (!Number.isInteger(dbPort) || dbPort <= 0) {
  throw new Error('DB_PORT must be a positive integer')
}

const nodeEnv = read('NODE_ENV', 'development')

const turnTtlSeconds = Number(read('TURN_CREDENTIAL_TTL_SECONDS', '3600'))

if (!Number.isInteger(turnTtlSeconds) || turnTtlSeconds <= 0) {
  throw new Error('TURN_CREDENTIAL_TTL_SECONDS must be a positive integer')
}

const rawTrustProxy = read('TRUST_PROXY', nodeEnv === 'production' ? '1' : '0')
const trustProxy =
  rawTrustProxy === 'true'
    ? true
    : rawTrustProxy === 'false'
      ? false
      : Number.isInteger(Number(rawTrustProxy))
        ? Number(rawTrustProxy)
        : 0

const dbPoolMax = Number(read('DB_POOL_MAX', '10'))
if (!Number.isInteger(dbPoolMax) || dbPoolMax <= 0) {
  throw new Error('DB_POOL_MAX must be a positive integer')
}

export const env = {
  port,
  nodeEnv,
  trustProxy,
  clientOrigin:
    nodeEnv === 'production'
      ? read('CLIENT_ORIGIN')
      : read('CLIENT_ORIGIN', 'http://localhost:5173'),
  databaseUrl: read('DATABASE_URL'),
  db: {
    host: read('DB_HOST', 'localhost'),
    port: dbPort,
    user: read('DB_USER', 'postgres'),
    password: read('DB_PASSWORD'),
    name: read('DB_NAME', 'wibe_social_db'),
    sslMode: read('DB_SSL').toLowerCase(),
    poolMax: dbPoolMax,
  },
  jwtSecret: read('JWT_SECRET'),
  jwtExpiresIn: read('JWT_EXPIRES_IN', '7d'),
  wibeChatApiKey: read('WIBECHAT_API_KEY'),
  wibeChatBaseUrl: read('WIBECHAT_BASE_URL', 'https://api.chat.zartek.in'),
  webrtc: {
    stunUrls: readList('STUN_URLS', [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
    ]),
    turnUrls: readList('TURN_URLS', []),
    turnUsername: read('TURN_USERNAME'),
    turnCredential: read('TURN_CREDENTIAL'),
    turnSharedSecret: read('TURN_SHARED_SECRET'),
    turnTtlSeconds,
  },
}
