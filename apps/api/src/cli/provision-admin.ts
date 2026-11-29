/**
 * Initial admin provisioning (local operator command, no passwords):
 *   npm run admin:provision -w @bixyshop/api -- --phone 09121234567 --name "نام" [--additional]
 * Creates or promotes the user to super_admin. They then log in with SMS OTP and enroll TOTP on first login.
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { eq, sql } from 'drizzle-orm'
import { maskPhone, normalizeIranMobile } from '@bixyshop/shared'
import { createDb, type Db } from '../db/client'
import { userRoles, users } from '../db/schema'
import { writeAudit } from '../core/audit'
import { grantRole } from '../modules/staff/roles'

export class ProvisionError extends Error {}

export interface ProvisionResult {
  status: 'created' | 'promoted' | 'unchanged'
  userId: string
  phoneMasked: string
}

export async function provisionAdmin(db: Db, input: { phone: string; name: string; additional?: boolean }): Promise<ProvisionResult> {
  const phone = normalizeIranMobile(input.phone)
  if (!phone) throw new ProvisionError('invalid Iranian mobile number')
  const name = input.name.trim()
  if (!name || name.length > 60) throw new ProvisionError('--name must be 1-60 characters')
  const phoneMasked = maskPhone(phone)

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin:provision'))`) // one provisioning at a time
    let [user] = await tx.select().from(users).where(eq(users.phoneE164, phone))
    if (user?.status === 'blocked') throw new ProvisionError('this user is blocked; unblock them first')
    const admins = await tx.select({ userId: userRoles.userId }).from(userRoles).where(eq(userRoles.role, 'super_admin'))
    if (user && admins.some((a) => a.userId === user!.id)) return { status: 'unchanged' as const, userId: user.id, phoneMasked }
    if (admins.length && !input.additional) throw new ProvisionError('a super_admin already exists; pass --additional to add another')

    const created = !user
    if (user) await tx.update(users).set({ displayName: name, updatedAt: new Date() }).where(eq(users.id, user.id))
    else [user] = await tx.insert(users).values({ phoneE164: phone, displayName: name }).returning()

    await grantRole(tx, { userId: user!.id, role: 'super_admin', actorUserId: null, source: 'cli' })
    await writeAudit(tx, {
      actorUserId: null,
      action: 'admin.provision',
      targetType: 'user',
      targetId: user!.id,
      metadata: { source: 'cli', created, additional: !!input.additional },
    })
    return { status: created ? ('created' as const) : ('promoted' as const), userId: user!.id, phoneMasked }
  })
}

const USAGE = 'usage: npm run admin:provision -w @bixyshop/api -- --phone 09121234567 --name "Name" [--additional]'

/** CLI entry; returns the exit code. Prints masked phone and next steps only (there are no secrets to print). */
export async function main(argv: string[], io: { db?: Db; log?: (s: string) => void; error?: (s: string) => void } = {}): Promise<number> {
  const log = io.log ?? console.log
  const error = io.error ?? console.error
  let values: { phone?: string; name?: string; additional?: boolean }
  try {
    values = parseArgs({ args: argv, options: { phone: { type: 'string' }, name: { type: 'string' }, additional: { type: 'boolean' } } }).values
  } catch (e) {
    error(`${(e as Error).message}\n${USAGE}`)
    return 2
  }
  if (!values.phone || !values.name) {
    error(USAGE)
    return 2
  }

  let db = io.db
  let close = async () => {}
  if (!db) {
    if (!process.env.DATABASE_URL) {
      error('DATABASE_URL is not set (create the root .env from .env.example)')
      return 2
    }
    const c = createDb(process.env.DATABASE_URL)
    db = c.db
    close = () => c.pool.end()
  }
  try {
    const r = await provisionAdmin(db, { phone: values.phone, name: values.name, additional: values.additional })
    log(
      r.status === 'unchanged'
        ? `${r.phoneMasked} is already a super_admin; nothing changed.`
        : [
            `super_admin ${r.status === 'created' ? 'created' : 'granted'} for ${r.phoneMasked} (audit event written).`,
            'Next steps:',
            '  1. Sign in on the website with this mobile number (SMS one-time code).',
            '  2. On first sign-in, enroll an authenticator app (TOTP); it is required for every admin session.',
          ].join('\n'),
    )
    return 0
  } catch (e) {
    error(e instanceof ProvisionError ? `refused: ${e.message}` : `provisioning failed: ${(e as Error).message}`)
    return 1
  } finally {
    await close()
  }
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
if (invokedDirectly) process.exitCode = await main(process.argv.slice(2))
