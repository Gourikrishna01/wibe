import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { closeDbPool, getDbPool, sanitizeDbError } from '../config/db'

function resolveMigrationsDir(): string {
  const localDir = path.resolve(__dirname, 'migrations')
  if (fsSync.existsSync(localDir)) {
    return localDir
  }
  return path.resolve(process.cwd(), 'src', 'db', 'migrations')
}

const MIGRATIONS_DIR = resolveMigrationsDir()

async function ensureMigrationsTable(): Promise<void> {
  const pool = getDbPool()
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
}

async function getAppliedMigrations(): Promise<Set<string>> {
  const pool = getDbPool()
  const result = await pool.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations ORDER BY filename ASC',
  )
  return new Set(result.rows.map((row) => row.filename))
}

export async function runMigrations(): Promise<string[]> {
  const pool = getDbPool()
  await ensureMigrationsTable()

  const entries = await fs.readdir(MIGRATIONS_DIR, { withFileTypes: true })
  const sqlFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort()

  const applied = await getAppliedMigrations()
  const newlyApplied: string[] = []

  for (const filename of sqlFiles) {
    if (applied.has(filename)) {
      continue
    }

    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, filename), 'utf8')
    const client = await pool.connect()

    try {
      await client.query('BEGIN')
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename])
      await client.query('COMMIT')
      newlyApplied.push(filename)
      console.log(`[migrate] Applied migration: ${filename}`)
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  if (newlyApplied.length === 0) {
    console.log('[migrate] No pending migrations.')
  }

  return newlyApplied
}

if (require.main === module) {
  runMigrations()
    .catch((err) => {
      const safe = sanitizeDbError(err)
      const detail =
        err instanceof Error && safe.message === 'Database connection failed'
          ? err.message
          : safe.message
      console.error(
        safe.code
          ? `[migrate] Migration failed (${safe.code}): ${detail}`
          : `[migrate] Migration failed: ${detail}`,
      )
      process.exitCode = 1
    })
    .finally(async () => {
      await closeDbPool()
    })
}
