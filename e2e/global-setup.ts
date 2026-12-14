// Empties the throwaway e2e database (so OTP throttles and the single super_admin start fresh), then
// provisions the staff account through the real CLI, exactly as an operator would.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { E2E_ENV } from './start-api.mjs'

export const STAFF_PHONE = '09120000001'
const apiDir = fileURLToPath(new URL('../apps/api/', import.meta.url))

export default async function globalSetup() {
  const pg = createRequire(apiDir + 'package.json')('pg')
  const client = new pg.Client({ connectionString: E2E_ENV.DATABASE_URL })
  await client.connect()
  try {
    const { rows } = await client.query(`select tablename from pg_tables where schemaname = 'public'`)
    if (rows.length) await client.query(`truncate ${rows.map((r: { tablename: string }) => `"${r.tablename}"`).join(', ')} restart identity cascade`)
  } finally {
    await client.end()
  }
  execFileSync(process.execPath, ['--import', 'tsx', 'src/cli/provision-admin.ts', '--phone', STAFF_PHONE, '--name', 'مدیر آزمایشی'], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: E2E_ENV.DATABASE_URL },
    stdio: 'inherit',
  })
}
