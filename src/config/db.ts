import { Pool, type PoolConfig } from 'pg'
import { env } from './env'

export interface DbHealthResult {
  database: string
  timestamp: string
}

export class DbConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DbConfigError'
  }
}

let pool: Pool | undefined

function getPgErrorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

/**
 * Maps PostgreSQL / network errors to safe messages without exposing secrets.
 */
export function sanitizeDbError(err: unknown): { code?: string; message: string } {
  if (err instanceof DbConfigError) {
    return { message: err.message }
  }

  const code = getPgErrorCode(err)

  switch (code) {
    case '28P01':
    case '28000':
      return { code, message: 'Database authentication failed' }
    case '3D000':
      return { code, message: 'Target database does not exist' }
    case 'ECONNREFUSED':
      return { code, message: 'Unable to connect to PostgreSQL server' }
    case 'ENOTFOUND':
      return { code, message: 'PostgreSQL host could not be resolved' }
    case 'ETIMEDOUT':
      return { code, message: 'PostgreSQL connection timed out' }
    case 'ECONNRESET':
    case '57P01':
    case '08006':
      return { code, message: 'PostgreSQL connection was interrupted' }
    case 'SELF_SIGNED_CERT_IN_CHAIN':
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return { code, message: 'PostgreSQL SSL certificate verification failed' }
    default:
      return { code, message: 'Database connection failed' }
  }
}

export function resolveDbSslConfig(options: {
  databaseUrl: string
  host: string
  sslMode: string
  nodeEnv: string
}): PoolConfig['ssl'] {
  const mode = options.sslMode.trim().toLowerCase()
  if (mode === 'false' || mode === 'disable' || mode === 'off') {
    return undefined
  }
  if (mode === 'no-verify') {
    return { rejectUnauthorized: false }
  }
  if (mode === 'true' || mode === 'require' || mode === 'verify-full') {
    return { rejectUnauthorized: true }
  }

  const lowerUrl = options.databaseUrl.toLowerCase()
  const isLocalHost =
    options.host === 'localhost' ||
    options.host === '127.0.0.1' ||
    options.host === '::1'

  if (
    lowerUrl.includes('sslmode=require') ||
    lowerUrl.includes('sslmode=verify-full') ||
    lowerUrl.includes('.neon.tech') ||
    (options.nodeEnv === 'production' && (Boolean(options.databaseUrl) || !isLocalHost))
  ) {
    return { rejectUnauthorized: true }
  }

  return undefined
}

export function isDbConfigured(): boolean {
  if (env.databaseUrl) {
    return !env.databaseUrl.includes('YOUR_POSTGRES_PASSWORD')
  }

  return Boolean(
    env.db.host &&
      env.db.user &&
      env.db.name &&
      env.db.password &&
      env.db.password !== 'YOUR_POSTGRES_PASSWORD',
  )
}

function assertDbConfigured(): void {
  if (env.databaseUrl) {
    if (env.databaseUrl.includes('YOUR_POSTGRES_PASSWORD')) {
      throw new DbConfigError('DATABASE_URL contains an unreplaced placeholder password')
    }
    return
  }

  if (!env.db.host || !env.db.user || !env.db.name) {
    throw new DbConfigError(
      'Database is not configured. Set DATABASE_URL or DB_HOST, DB_USER, DB_PASSWORD, and DB_NAME.',
    )
  }

  if (!env.db.password || env.db.password === 'YOUR_POSTGRES_PASSWORD') {
    throw new DbConfigError(
      env.nodeEnv === 'production'
        ? 'Database is not configured. Set DATABASE_URL in your deployment environment variables.'
        : 'DB_PASSWORD is not configured in server/.env (or set DATABASE_URL).',
    )
  }
}

export function buildPoolConfig(): PoolConfig {
  const ssl = resolveDbSslConfig({
    databaseUrl: env.databaseUrl,
    host: env.db.host,
    sslMode: env.db.sslMode,
    nodeEnv: env.nodeEnv,
  })

  if (env.databaseUrl) {
    return {
      connectionString: env.databaseUrl,
      ssl,
      max: env.db.poolMax,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    }
  }

  return {
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.name,
    ssl,
    max: env.db.poolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  }
}

/**
 * Returns the shared PostgreSQL Pool instance.
 */
export function getDbPool(): Pool {
  assertDbConfigured()

  if (!pool) {
    pool = new Pool(buildPoolConfig())
    pool.on('error', (err) => {
      const safe = sanitizeDbError(err)
      console.error(
        safe.code
          ? `[db] Unexpected pool error (${safe.code}): ${safe.message}`
          : `[db] Unexpected pool error: ${safe.message}`,
      )
    })
  }

  return pool
}

/**
 * Verifies PostgreSQL connectivity by acquiring a client and running a lightweight query.
 */
export async function testDatabaseConnection(): Promise<DbHealthResult> {
  const activePool = getDbPool()
  const client = await activePool.connect()

  try {
    const result = await client.query<{ now: Date | string; database: string }>(
      'SELECT NOW() AS now, current_database() AS database',
    )
    const row = result.rows[0]
    const timestamp =
      row?.now instanceof Date ? row.now.toISOString() : String(row?.now ?? new Date().toISOString())

    return {
      database: row?.database ?? env.db.name,
      timestamp,
    }
  } finally {
    client.release()
  }
}

/**
 * Closes the shared PostgreSQL Pool if it has been initialized.
 */
export async function closeDbPool(): Promise<void> {
  if (pool) {
    const current = pool
    pool = undefined
    await current.end()
  }
}
