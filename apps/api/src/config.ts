import { z } from 'zod'

const bool = (def: 'true' | 'false') => z.stringbool().default(def === 'true')

/**
 * One origin or a comma-separated list, each normalised to `new URL(v).origin` (trailing slash, case and default
 * port folded). A value with a path, query or fragment is refused: an origin never has one.
 */
const originList = z.string().transform((v, ctx) => {
  const out: string[] = []
  for (const raw of v.split(',').map((x) => x.trim()).filter(Boolean)) {
    let u: URL
    try {
      u = new URL(raw)
    } catch {
      ctx.addIssue({ code: 'custom', message: 'must be an http(s) origin, e.g. https://bixyshop.ir' })
      return z.NEVER
    }
    if (!/^https?:$/.test(u.protocol) || (u.pathname !== '/' && u.pathname !== '') || u.search || u.hash || u.username) {
      ctx.addIssue({ code: 'custom', message: 'must be an origin only (scheme://host[:port]), without a path' })
      return z.NEVER
    }
    out.push(u.origin)
  }
  if (!out.length) {
    ctx.addIssue({ code: 'custom', message: 'needs at least one origin' })
    return z.NEVER
  }
  return out
})

const envSchema = z.object({
  // staging = a hosted pre-launch deployment (e.g. Coolify): production hardening, but the mock SMS provider
  // and the pin-protected dev inbox stay allowed because no SMS vendor is approved yet. It never sells anything.
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  TZ: z.string().default('Asia/Tehran'),
  APP_LOCALE: z.string().default('fa-IR'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: bool('false'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL'),
  SESSION_SECRET: z.string().min(32),
  OTP_PEPPER: z.string().min(16),
  MFA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64-encoded'),
  COOKIE_SECURE: bool('false'),
  /** Allowed browser origins (CSRF Origin check); the first is the canonical one. */
  PUBLIC_ORIGIN: originList,
  SMS_PROVIDER: z.enum(['mock']).default('mock'),
  DEV_INBOX_ENABLED: bool('false'),
  MOCK_INBOX_PIN: z.string().min(8).optional(),
  /** false: the dev inbox refuses phones that hold a staff role (a PIN holder can't sign in as staff). */
  DEV_INBOX_ALLOW_STAFF: bool('false'),
  // Minimum 6 outside tests (checked in loadConfig).
  OTP_LENGTH: z.coerce.number().int().min(4).max(8).default(6),
  OTP_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(120),
  OTP_RESEND_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
  /** Global cap on OTP SMS sends per hour (cost and abuse ceiling). Over budget, new sends are refused. */
  SMS_HOURLY_BUDGET: z.coerce.number().int().min(1).default(300),
  LIVE_PAYMENT_ENABLED: bool('false'),
  LIVE_KYC_ENABLED: bool('false'),
  LIVE_SMS_ENABLED: bool('false'),
  LIVE_SUPPORT_ENABLED: bool('false'),
  PRODUCTION_CHECKOUT_ENABLED: bool('false'),
  /**
   * BIXY-06 live chat behind the SupportAdapter. `mock` (default): no widget, signed mock webhooks outside production.
   * `chatwoot`: a self-hosted Chatwoot (pilot not approved yet) and needs LIVE_SUPPORT_ENABLED and the four values below.
   */
  SUPPORT_PROVIDER: z.enum(['mock', 'chatwoot']).default('mock'),
  CHATWOOT_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),
  CHATWOOT_WEBSITE_TOKEN: z.string().min(8).optional(),
  /** Inbox «identity validation» token: identifier_hash = HMAC-SHA256(token, identifier). Server-side only. */
  CHATWOOT_HMAC_TOKEN: z.string().min(16).optional(),
  /** Shared secret of the signed webhook (x-chatwoot-signature). Server-side only. */
  CHATWOOT_WEBHOOK_SECRET: z.string().min(16).optional(),
  /** Checkout price quote lifetime (PRD §3.3: e.g. 10–15 minutes). */
  QUOTE_TTL_SECONDS: z.coerce.number().int().min(60).max(1800).default(900),
})

export type Config = z.infer<typeof envSchema>

/** Marker used by every placeholder secret in .env.example; production refuses to start with it. */
const PLACEHOLDER = /insecure|change[-_]?me|example|placeholder/i

function productionProblems(c: Config): string[] {
  const p: string[] = []
  if (c.NODE_ENV === 'production') {
    if (c.SMS_PROVIDER === 'mock') p.push('SMS_PROVIDER=mock is not allowed in production')
    if (c.DEV_INBOX_ENABLED) p.push('DEV_INBOX_ENABLED must be false in production')
    // BIXY-04: no KYC vendor adapter exists (Zohal, Finnotech, api.ir are candidates only); production has no
    // automatic check, every request goes to staff review.
    if (c.LIVE_KYC_ENABLED) p.push('LIVE_KYC_ENABLED: no approved KYC provider adapter exists')
    // BIXY-05: ZarinPal / NextPay are disabled contracts until a PSP accepts the business and credentials are approved.
    if (c.LIVE_PAYMENT_ENABLED) p.push('LIVE_PAYMENT_ENABLED: no approved payment provider adapter exists')
    // BIXY-07 launch gate (CLOSED): no SMS vendor adapter and no CAPTCHA/proof-of-work in front of OTP sends (F-06);
    // checkout needs approved payment/SMS/KYC/hosting vendors and those adapters first (GET /api/admin/launch-gate).
    if (c.LIVE_SMS_ENABLED) p.push('LIVE_SMS_ENABLED: no approved SMS adapter and no CAPTCHA/proof-of-work before OTP sends (F-06)')
    if (c.PRODUCTION_CHECKOUT_ENABLED) p.push('PRODUCTION_CHECKOUT_ENABLED: the launch gate is closed (no approved live payment, SMS or KYC adapter)')
  } else if (c.LIVE_PAYMENT_ENABLED || c.LIVE_KYC_ENABLED || c.LIVE_SMS_ENABLED || c.LIVE_SUPPORT_ENABLED || c.PRODUCTION_CHECKOUT_ENABLED) {
    // Staging runs mocks only; a live gate there would mean real money or identity data on a mock-SMS system.
    p.push('LIVE_* and PRODUCTION_CHECKOUT_ENABLED must stay false in staging')
  }
  if (!c.COOKIE_SECURE) p.push('COOKIE_SECURE must be true in production and staging')
  if (!c.PUBLIC_ORIGIN.every((o) => o.startsWith('https://'))) p.push('PUBLIC_ORIGIN must be https in production and staging')
  for (const k of ['SESSION_SECRET', 'OTP_PEPPER', 'MOCK_INBOX_PIN', 'CHATWOOT_HMAC_TOKEN', 'CHATWOOT_WEBHOOK_SECRET'] as const) {
    if (c[k] && PLACEHOLDER.test(c[k])) p.push(`${k} is a placeholder value`)
  }
  const mfaKey = Buffer.from(c.MFA_ENCRYPTION_KEY, 'base64')
  if (PLACEHOLDER.test(mfaKey.toString('latin1')) || new Set(mfaKey).size < 8) p.push('MFA_ENCRYPTION_KEY is a placeholder value')
  if (c.OTP_PEPPER.length < 32) p.push('OTP_PEPPER must be at least 32 characters in production')
  if (new Set(c.SESSION_SECRET).size < 10) p.push('SESSION_SECRET is too weak')
  return p
}

/** Validates the environment. Throws with variable names only, never values. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`Invalid configuration:\n  ${lines.join('\n  ')}`)
  }
  const c = parsed.data
  const problems = c.NODE_ENV === 'production' || c.NODE_ENV === 'staging' ? productionProblems(c) : []
  if (c.DEV_INBOX_ENABLED && !c.MOCK_INBOX_PIN) problems.push('MOCK_INBOX_PIN is required when DEV_INBOX_ENABLED=true')
  if (c.NODE_ENV !== 'test' && c.OTP_LENGTH < 6) problems.push('OTP_LENGTH must be at least 6 outside tests')
  if (c.SUPPORT_PROVIDER === 'chatwoot') {
    if (!c.LIVE_SUPPORT_ENABLED && c.NODE_ENV !== 'test') problems.push('SUPPORT_PROVIDER=chatwoot needs LIVE_SUPPORT_ENABLED=true (approved pilot)')
    for (const k of ['CHATWOOT_BASE_URL', 'CHATWOOT_WEBSITE_TOKEN', 'CHATWOOT_HMAC_TOKEN', 'CHATWOOT_WEBHOOK_SECRET'] as const) if (!c[k]) problems.push(`${k} is required when SUPPORT_PROVIDER=chatwoot`)
  }
  if (problems.length) throw new Error(`Unsafe configuration:\n  ${problems.join('\n  ')}`)
  return c
}
