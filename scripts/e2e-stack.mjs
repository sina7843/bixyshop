#!/usr/bin/env node
// T-01: E2E smoke + axe against the compose stack (http://localhost:8180), run in the Playwright 1.56.0 Linux
// image, the same image as design QA. Needs the stack up with the local test override (dev inbox on, staff phones
// allowed), see docs/RUNNING.md section 5. Arguments go to `playwright test` (e.g. `-g 404`).
//
// Test-only provisioning: each run creates a fresh staff account through the real CLI inside the api container
// (`--additional`), and hands its one-time enrollment code to the test through the environment. The test enrolls
// TOTP in the UI and keeps the secret in memory only; nothing is written to the repo.
import { execFileSync, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const project = process.env.E2E_COMPOSE_PROJECT || 'bixyshop'
const inApi = (...args) => execFileSync('docker', ['compose', '-p', project, 'exec', '-T', 'api', ...args], { cwd: root, encoding: 'utf8' })

// A new phone per run: the stack's database keeps OTP throttles and staff accounts between runs.
const staffPhone = '0912' + String(Date.now()).slice(-7)
const out = inApi('node', '--import', 'tsx', 'src/cli/provision-admin.ts', '--phone', staffPhone, '--name', 'مدیر آزمایشی', '--additional')
const code = out.match(/enrollment code \(valid 24 h, single use\): (\S+)/)?.[1]
if (!code) throw new Error(`provisioning printed no enrollment code:\n${out}`)
const pin = inApi('printenv', 'MOCK_INBOX_PIN').trim()
// BIXY-02: the fictional, browse-only demo catalog (idempotent) for e2e/catalog.spec.ts.
inApi('node', '--import', 'tsx', 'src/cli/seed-demo.ts')
// BIXY-05: the mock-sale game (simulated approval, tests only); each run adds 5 codes / units.
inApi('node', '--import', 'tsx', 'src/cli/seed-mock-sale.ts')

// Inside the container, localhost:8180 is forwarded to web:8080 on the compose network, so the page origin is
// http://localhost:8180 like on the host and the api's Origin/CSRF check sees the real value.
const proxy = `require('net').createServer(c=>{const u=require('net').connect(8080,'web');c.pipe(u).pipe(c);u.on('error',()=>c.destroy());c.on('error',()=>u.destroy())}).listen(8180,'127.0.0.1')`
const env = { E2E_BASE_URL: 'http://localhost:8180', E2E_STAFF_PHONE: staffPhone, E2E_ENROLLMENT_CODE: code, E2E_INBOX_PIN: pin }
const run = spawnSync(
  'docker',
  [
    'run', '--rm', '--network', `${project}_edge`, '-v', `${root}:/work`, '-w', '/work',
    ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    'mcr.microsoft.com/playwright:v1.56.0-noble',
    'sh', '-c', `node -e "${proxy}" & sleep 1; exec node node_modules/@playwright/test/cli.js test "$@"`, 'e2e', ...process.argv.slice(2),
  ],
  { stdio: 'inherit' },
)
process.exit(run.status ?? 1)
