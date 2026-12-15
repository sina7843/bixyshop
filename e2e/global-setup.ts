// Empties the throwaway e2e database (so OTP throttles and the single super_admin start fresh), then
// provisions the staff account through the real CLI, exactly as an operator would. Against the compose stack
// (E2E_BASE_URL) scripts/e2e-stack.mjs has already provisioned a fresh staff phone and set E2E_ENROLLMENT_CODE.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { E2E_ENV } from './start-api.mjs'

export const STAFF_PHONE = process.env.E2E_STAFF_PHONE ?? '09120000001'
const apiDir = fileURLToPath(new URL('../apps/api/', import.meta.url))

export default async function globalSetup() {
  if (process.env.E2E_BASE_URL) return
  const pg = createRequire(apiDir + 'package.json')('pg')
  const client = new pg.Client({ connectionString: E2E_ENV.DATABASE_URL })
  await client.connect()
  try {
    const { rows } = await client.query(`select tablename from pg_tables where schemaname = 'public'`)
    // audit_events refuses TRUNCATE (F-07); replica mode skips that trigger for this throwaway database only.
    if (rows.length) {
      await client.query('begin')
      await client.query('set local session_replication_role = replica')
      await client.query(`truncate ${rows.map((r: { tablename: string }) => `"${r.tablename}"`).join(', ')} restart identity cascade`)
      await client.query('commit')
    }
  } finally {
    await client.end()
  }
  const out = execFileSync(process.execPath, ['--import', 'tsx', 'src/cli/provision-admin.ts', '--phone', STAFF_PHONE, '--name', 'مدیر آزمایشی'], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: E2E_ENV.DATABASE_URL },
  }).toString()
  // BIXY-02: the fictional, browse-only demo catalog (e2e/catalog.spec.ts).
  execFileSync(process.execPath, ['--import', 'tsx', 'src/cli/seed-demo.ts'], { cwd: apiDir, env: { ...process.env, DATABASE_URL: E2E_ENV.DATABASE_URL } })
  // BIXY-05: one fictional game sellable under a simulated approval (tests only; refused in production/staging).
  execFileSync(process.execPath, ['--import', 'tsx', 'src/cli/seed-mock-sale.ts'], { cwd: apiDir, env: { ...process.env, ...E2E_ENV } })
  // The one-time TOTP enrollment code the operator hands over (F-02); workers read it from the environment.
  process.env.E2E_ENROLLMENT_CODE = out.match(/enrollment code \(valid 24 h, single use\): (\S+)/)![1]
}
