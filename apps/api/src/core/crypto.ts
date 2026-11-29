import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex')

export const hmacHex = (secret: string, value: string) => createHmac('sha256', secret).update(value).digest('hex')

export const hmacB64url = (secret: string, value: string) => createHmac('sha256', secret).update(value).digest('base64url')

/** 32 random bytes, base64url (session tokens). */
export const randomToken = () => randomBytes(32).toString('base64url')

/** Constant-time string comparison; false on length mismatch. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

/** Full IPs are never stored: keyed hash, truncated (enough to correlate, not to reverse). */
export const hashIp = (secret: string, ip: string | undefined) => (ip ? hmacHex(secret, `ip:${ip}`).slice(0, 32) : null)
