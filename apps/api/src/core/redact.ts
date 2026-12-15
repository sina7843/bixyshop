import { maskPhone } from '@bixyshop/shared'

/** Keys whose values never leave the process: codes, tokens, secrets, credentials. */
const SECRET_KEY = /^(code|otp|pin|cookie|authorization)$|token|secret|password|otp|pepper|credential|totp|nationalcode|national_code/i
const PHONE_KEY = /phone/i
const PHONE_VALUE = /^(\+|00)?(98|0)?9\d{9}$/

export const REDACTED = '[REDACTED]'

/** Deep-copies `value`, replacing secret-named fields with [REDACTED] and masking phones (0912***6789). */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 8) return REDACTED
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY.test(k)) out[k] = REDACTED
      else if (PHONE_KEY.test(k) && v != null) out[k] = maskPhone(String(v))
      else out[k] = redact(v, depth + 1)
    }
    return out
  }
  if (typeof value === 'string' && PHONE_VALUE.test(value.replace(/[\s-]/g, ''))) return maskPhone(value)
  return value
}

/** Paths for pino's redact option (logger). */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'req.headers["x-mock-inbox-pin"]',
  'res.headers["set-cookie"]',
  'req.remoteAddress', // full IPs are not kept anywhere; use the request's ipHash when correlation is needed
  'req.remotePort',
  ...['code', 'otp', 'secret', 'password', 'token', 'phone', 'nationalCode'].flatMap((k) => [k, `*.${k}`]),
  // Query errors: bound values (phones, hashes, session ids) and pg's "Key (col)=(value)" detail.
  ...['params', 'detail'].flatMap((k) => [`err.${k}`, `err.cause.${k}`]),
]

/** A query error: drizzle's wrapper (query + params) or a pg DatabaseError (severity), directly or as the cause. */
const isDbError = (e: object): boolean => 'params' in e || 'query' in e || 'severity' in e

/**
 * pino `err` serializer (also used explicitly). Query errors carry bound values (phones, OTP text, hashes) in
 * their message, stack, params, detail and even the driver's message ("invalid input syntax …: \"value\""),
 * which redact paths can't reach: keep only the name and the error codes (U-01). Other errors keep
 * message and stack.
 */
export function loggableError(err: unknown): unknown {
  if (!(err instanceof Error)) return err
  const cause = err.cause as ({ code?: unknown } & object) | undefined
  const code = (err as { code?: unknown }).code
  if (isDbError(err) || (cause && typeof cause === 'object' && isDbError(cause))) {
    // `sqlState`, not `code`: the redact paths censor any `*.code` (OTP codes).
    return { type: err.name, ...(code !== undefined ? { sqlState: code } : {}), causeCode: cause?.code }
  }
  return { type: err.name, message: err.message, stack: err.stack, ...(code !== undefined ? { sqlState: code } : {}) }
}

export function logCensor(value: unknown, path: string[]): unknown {
  return path.at(-1) === 'phone' && value != null ? maskPhone(String(value)) : REDACTED
}

/** Request log serializer: like Fastify's default, but /api/dev/ URLs lose their query (it carries a phone, F-09). */
export function logReq(req: { method: string; url: string; host?: string }) {
  return { method: req.method, url: req.url.startsWith('/api/dev/') ? req.url.split('?')[0] : req.url, host: req.host }
}
