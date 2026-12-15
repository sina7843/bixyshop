// `npm run db:migrate -w @bixyshop/api` (needs DATABASE_URL in the environment, as the database owner).
// With APP_DB_PASSWORD set it also gives the app role bixy_app LOGIN with that password (F-07); the api then
// connects as bixy_app (compose.yaml, docker-compose.coolify.yaml).
import { runMigrations, setAppRolePassword } from './client'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}
try {
  await runMigrations(url)
  console.log('migrations applied')
  const appPassword = process.env.APP_DB_PASSWORD
  if (appPassword) {
    await setAppRolePassword(url, appPassword)
    console.log('app role bixy_app can log in')
  }
} catch (err) {
  console.error('migration failed:', err instanceof Error ? err.message : err)
  process.exit(1)
}
