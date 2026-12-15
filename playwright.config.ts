import { defineConfig, devices } from '@playwright/test'

// BIXY-01 smoke + axe. Two targets, same tests:
// - `npm run test:e2e` (T-01): the compose stack, from the Playwright 1.56.0 image (scripts/e2e-stack.mjs sets
//   E2E_BASE_URL=http://localhost:8180 and provisions the staff account). No web servers are started here.
// - `npm run test:e2e:dev`: needs the test DB container (npm run test:db:up). Starts the api (mock values,
//   throwaway database bixy_e2e, see e2e/start-api.mjs) and the Vite dev server, or reuses ones already running.
const stack = process.env.E2E_BASE_URL

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1, // one shared database and per-IP OTP limits
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: stack ?? 'http://localhost:5180',
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'mobile-chromium', use: { ...devices['Pixel 7'] } }],
  webServer: stack
    ? undefined
    : [
        { command: 'node e2e/start-api.mjs', url: 'http://127.0.0.1:4100/api/health/live', reuseExistingServer: true, timeout: 120_000 },
        { command: 'npm run dev -w @bixyshop/web', url: 'http://localhost:5180', reuseExistingServer: true, timeout: 120_000 },
      ],
})
