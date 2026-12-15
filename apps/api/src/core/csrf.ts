import type { FastifyRequest } from 'fastify'
import { AppError } from './errors'
import { hmacB64url, safeEqual } from './crypto'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** CSRF token bound to the session id: HMAC(SESSION_SECRET, 'csrf:' + sessionId). Stateless, rotates with the session. */
export const csrfTokenFor = (secret: string, sessionId: string) => hmacB64url(secret, `csrf:${sessionId}`)

/**
 * Global onRequest hook (runs after the session loader).
 * State-changing requests: an Origin header, when present, must be one of PUBLIC_ORIGIN;
 * with a session, x-csrf-token must equal the session-bound token.
 */
export async function csrfGuard(req: FastifyRequest): Promise<void> {
  if (SAFE_METHODS.has(req.method)) return
  const origin = req.headers.origin
  if (origin !== undefined && !req.server.config.PUBLIC_ORIGIN.includes(origin)) throw new AppError('CSRF_FAILED')
  if (!req.session) return
  const header = req.headers['x-csrf-token']
  if (typeof header !== 'string' || !safeEqual(header, csrfTokenFor(req.server.config.SESSION_SECRET, req.session.id))) {
    throw new AppError('CSRF_FAILED')
  }
}
