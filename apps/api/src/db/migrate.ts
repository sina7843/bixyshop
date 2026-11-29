// `npm run db:migrate -w @bixyshop/api` (needs DATABASE_URL in the environment)
import { runMigrations } from './client'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}
try {
  await runMigrations(url)
  console.log('migrations applied')
} catch (err) {
  console.error('migration failed:', err instanceof Error ? err.message : err)
  process.exit(1)
}
