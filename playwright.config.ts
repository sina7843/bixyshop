import { defineConfig, devices } from '@playwright/test'

// BIXY-01 smoke. Needs the test DB container (npm run test:db:up). Starts the api (mock values, throwaway
// database bixy_e2e, see e2e/start-api.mjs) and the Vite dev server, or reuses ones already running.
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1, // one shared database and per-IP OTP limits
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:3100',
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'mobile-chromium', use: { ...devices['Pixel 7'] } }],
  webServer: [
    { command: 'node e2e/start-api.mjs', url: 'http://127.0.0.1:4100/api/health/live', reuseExistingServer: true, timeout: 120_000 },
    { command: 'npm run dev -w @bixyshop/web', url: 'http://localhost:3100', reuseExistingServer: true, timeout: 120_000 },
  ],
})
