import { closeDbPool, sanitizeDbError, testDatabaseConnection } from '../config/db'

async function run(): Promise<void> {
  try {
    const info = await testDatabaseConnection()
    console.log(
      `[db-test] Connected to PostgreSQL database "${info.database}" at ${info.timestamp}`,
    )
  } catch (err) {
    const safe = sanitizeDbError(err)
    console.error(
      safe.code
        ? `[db-test] Connection failed (${safe.code}): ${safe.message}`
        : `[db-test] Connection failed: ${safe.message}`,
    )
    process.exitCode = 1
  } finally {
    await closeDbPool()
  }
}

void run()
