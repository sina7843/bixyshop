// Starts the api on 127.0.0.1:4100 against a throwaway database (bixy_e2e) in the bixyshop-testdb container,
// with mock-only values. Used by Playwright (webServer) and for manual curl checks:
//   npm run test:db:up && node e2e/start-api.mjs
// Nothing here is a secret: these values only ever unlock a local mock system. Never reuse them anywhere real.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const apiDir = fileURLToPath(new URL('../apps/api/', import.meta.url))
const pg = createRequire(apiDir + 'package.json')('pg')

const ADMIN_URL = process.env.E2E_ADMIN_DATABASE_URL ?? 'postgres://bixy:bixy@127.0.0.1:55441/bixy_test'
const DB_NAME = 'bixy_e2e'

export const E2E_ENV = {
  NODE_ENV: 'development',
  TZ: 'Asia/Tehran',
  APP_LOCALE: 'fa-IR',
  HOST: '127.0.0.1',
  PORT: '4100',
  LOG_LEVEL: 'warn',
  DATABASE_URL: ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`),
  SESSION_SECRET: 'e2e-mock-session-signing-value-0123456789abcdef',
  OTP_PEPPER: 'e2e-mock-otp-pepper-0123456789abcdef',
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  COOKIE_SECURE: 'false',
  PUBLIC_ORIGIN: 'http://localhost:5180',
  SMS_PROVIDER: 'mock',
  DEV_INBOX_ENABLED: 'true',
  MOCK_INBOX_PIN: 'e2e-inbox-pin-1234',
  // The staff smoke test reads its login code from the inbox (F-09 refuses staff phones otherwise).
  DEV_INBOX_ALLOW_STAFF: 'true',
  OTP_LENGTH: '6',
  OTP_TTL_SECONDS: '120',
  OTP_RESEND_SECONDS: '60',
}

async function ensureDatabase() {
  const client = new pg.Client({ connectionString: ADMIN_URL })
  await client.connect()
  try {
    const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [DB_NAME])
    if (!rowCount) await client.query(`create database ${DB_NAME}`)
  } finally {
    await client.end()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await ensureDatabase()
  const env = { ...process.env, ...E2E_ENV }
  const tsx = (args) => spawn(process.execPath, ['--import', 'tsx', ...args], { cwd: apiDir, env, stdio: 'inherit' })
  const migrate = tsx(['src/db/migrate.ts'])
  const code = await new Promise((r) => migrate.on('exit', r))
  if (code !== 0) process.exit(code ?? 1)
  const server = tsx(['src/server.ts'])
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.kill(s))
  server.on('exit', (c) => process.exit(c ?? 0))
}
