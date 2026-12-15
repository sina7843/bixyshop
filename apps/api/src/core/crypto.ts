import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { isIPv6 } from 'node:net'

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

/**
 * Rate-limit identity of a client address: IPv4 as is (IPv4-mapped IPv6 unwrapped), IPv6 by its /64 prefix,
 * because one subscriber usually holds a whole /64 and could otherwise rotate addresses to reset per-IP limits.
 */
export function ipKey(ip: string): string {
  const addr = ip.split('%')[0]!
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr)
  if (mapped) return mapped[1]!
  if (!isIPv6(addr)) return addr
  const [head = '', tail] = addr.split('::')
  const h = head ? head.split(':') : []
  const t = tail ? tail.split(':') : []
  const groups = tail === undefined ? h : [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`
}

/** Full IPs are never stored: keyed hash of ipKey(ip), truncated (enough to correlate, not to reverse). */
export const hashIp = (secret: string, ip: string | undefined) => (ip ? hmacHex(secret, `ip:${ipKey(ip)}`).slice(0, 32) : null)
