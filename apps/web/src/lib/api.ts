// Fetch wrapper for the BixyShop API (same origin: Vite proxies /api in dev, nginx in compose).
// Sends the session cookie and the CSRF header, and turns every failure into an ApiError whose
// messageFa can be shown as is (server wording, or the shared catalogue for a known code).
import { ERROR_MESSAGES_FA, type ErrorCode } from '@bixyshop/shared'

export const NETWORK_MESSAGE_FA = 'اتصال به سرور برقرار نشد. اتصال اینترنت را بررسی کنید و دوباره امتحان کنید.'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** Server error code, or 'NETWORK' when no usable response arrived. */
    readonly errorCode: ErrorCode | 'NETWORK',
    readonly messageFa: string,
    readonly retryAfter?: number,
    readonly requestId?: string,
    readonly details?: unknown,
  ) {
    super(`${errorCode} (${status})`)
  }
}

// Bound to the session by the server (HMAC of the session id); refreshed from /auth/me and login.
let csrfToken: string | null = null
export const setCsrfToken = (token: string | null) => {
  csrfToken = token
}
// QA-02: on a direct load a page may send its first POST before /auth/me has answered; such a write waits for the
// session, so it carries the token. session.ts registers the loader (this file cannot import it: import cycle).
let loadToken: (() => Promise<unknown>) | null = null
export const setCsrfLoader = (load: () => Promise<unknown>) => {
  loadToken = load
}
/** For requests that cannot go through api() (raw file uploads). */
export const getCsrfToken = () => csrfToken

export async function api<T>(path: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown } = {}): Promise<T> {
  const method = options.method ?? 'GET'
  if (method !== 'GET' && !csrfToken) await loadToken?.()
  const headers: Record<string, string> = { accept: 'application/json' }
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (method !== 'GET' && csrfToken) headers['x-csrf-token'] = csrfToken

  let res: Response
  try {
    res = await fetch(path, { method, headers, credentials: 'include', body: options.body === undefined ? undefined : JSON.stringify(options.body) })
  } catch {
    throw new ApiError(0, 'NETWORK', NETWORK_MESSAGE_FA)
  }

  const data: any = await res.json().catch(() => null)
  if (res.ok) return data as T

  const code = data?.errorCode as ErrorCode | undefined
  if (!code) throw new ApiError(res.status, res.status >= 500 ? 'INTERNAL_ERROR' : 'NETWORK', res.status >= 500 ? ERROR_MESSAGES_FA.INTERNAL_ERROR : NETWORK_MESSAGE_FA)
  const retryAfter = typeof data.retryAfter === 'number' ? data.retryAfter : Number(res.headers.get('retry-after')) || undefined
  throw new ApiError(res.status, code, data.messageFa || ERROR_MESSAGES_FA[code] || ERROR_MESSAGES_FA.INTERNAL_ERROR, retryAfter, data.requestId, data.details)
}

/** Message to show for any thrown value. */
export const errorMessage = (e: unknown): string => (e instanceof ApiError ? e.messageFa : ERROR_MESSAGES_FA.INTERNAL_ERROR)
