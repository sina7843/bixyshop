import { runMigrations } from '../src/db/client'

/** Runs once per `vitest run`: applies migrations to the test database (npm run test:db:up first). */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://bixy:bixy@127.0.0.1:55441/bixy_test'
  try {
    await runMigrations(url)
  } catch (err) {
    throw new Error(
      `Test database not reachable or migration failed (${err instanceof Error ? err.message : err}). Run \`npm run test:db:up\` first.`,
    )
  }
}
