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
  ...['code', 'otp', 'secret', 'password', 'token', 'phone'].flatMap((k) => [k, `*.${k}`]),
  // Query errors: bound values (phones, hashes, session ids) and pg's "Key (col)=(value)" detail.
  ...['params', 'detail'].flatMap((k) => [`err.${k}`, `err.cause.${k}`]),
]

/**
 * Drizzle's DrizzleQueryError puts the bound params into its message and stack ("params: +98912…"),
 * which redact paths can't reach. Log the SQL text and the driver's error code/message instead.
 */
export function loggableError(err: unknown): unknown {
  if (!(err instanceof Error) || !('params' in err) || !('query' in err)) return err
  const cause = err.cause as { code?: unknown; message?: unknown } | undefined
  return { type: err.name, query: err.query, causeCode: cause?.code, causeMessage: cause?.message }
}

export function logCensor(value: unknown, path: string[]): unknown {
  return path.at(-1) === 'phone' && value != null ? maskPhone(String(value)) : REDACTED
}

/** Request log serializer: like Fastify's default, but /api/dev/ URLs lose their query (it carries a phone, F-09). */
export function logReq(req: { method: string; url: string; host?: string }) {
  return { method: req.method, url: req.url.startsWith('/api/dev/') ? req.url.split('?')[0] : req.url, host: req.host }
}
