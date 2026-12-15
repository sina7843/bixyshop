import type { FastifyReply } from 'fastify'
import type { Config } from '../config'
import { SESSION_POLICY, type SessionKind } from './sessions'

export const SESSION_COOKIE = 'bx_sid'
export const CSRF_COOKIE = 'bx_csrf'

/**
 * Host-only cookies (no Domain attribute) on Path=/, SameSite=Lax; Secure when COOKIE_SECURE (required in production).
 * bx_sid is httpOnly; bx_csrf is readable by the web app so it can echo it in x-csrf-token.
 */
export function setSessionCookies(reply: FastifyReply, config: Config, token: string, csrfToken: string, kind: SessionKind): void {
  const base = { path: '/', sameSite: 'lax' as const, secure: config.COOKIE_SECURE, maxAge: SESSION_POLICY[kind].absoluteMs / 1000 }
  reply.setCookie(SESSION_COOKIE, token, { ...base, httpOnly: true })
  reply.setCookie(CSRF_COOKIE, csrfToken, { ...base, httpOnly: false })
}

export function clearSessionCookies(reply: FastifyReply, config: Config): void {
  const base = { path: '/', sameSite: 'lax' as const, secure: config.COOKIE_SECURE }
  reply.clearCookie(SESSION_COOKIE, { ...base, httpOnly: true })
  reply.clearCookie(CSRF_COOKIE, base)
}
