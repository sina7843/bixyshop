import { defineConfig } from 'vitest/config'

// Test-only values (not secrets). Tests share one database, so files run one at a time.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://bixy:bixy@127.0.0.1:55441/bixy_test'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    fileParallelism: false,
    testTimeout: 15_000,
    env: {
      NODE_ENV: 'test',
      TZ: 'Asia/Tehran',
      DATABASE_URL: TEST_DATABASE_URL,
      SESSION_SECRET: 'test-session-signing-value-0123456789abcdef',
      OTP_PEPPER: 'test-otp-pepper-0123456789abcdef',
      MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      COOKIE_SECURE: 'false',
      PUBLIC_ORIGIN: 'http://localhost:3100',
      SMS_PROVIDER: 'mock',
      DEV_INBOX_ENABLED: 'true',
      MOCK_INBOX_PIN: 'test-inbox-pin-1234',
      OTP_LENGTH: '5',
      OTP_TTL_SECONDS: '120',
      OTP_RESEND_SECONDS: '60',
    },
  },
})
