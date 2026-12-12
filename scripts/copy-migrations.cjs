const fs = require('node:fs')
const path = require('node:path')

const srcMigrationsDir = path.resolve(__dirname, '..', 'src', 'db', 'migrations')
const distMigrationsDir = path.resolve(__dirname, '..', 'dist', 'db', 'migrations')

fs.mkdirSync(distMigrationsDir, { recursive: true })

for (const entry of fs.readdirSync(srcMigrationsDir, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.sql')) {
    fs.copyFileSync(
      path.join(srcMigrationsDir, entry.name),
      path.join(distMigrationsDir, entry.name),
    )
  }
}
