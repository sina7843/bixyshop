/**
 * Initial admin provisioning (local operator command, no passwords):
 *   npm run admin:provision -w @bixyshop/api -- --phone 09121234567 --name "نام" [--additional]
 * Creates or promotes the user to super_admin and prints a one-time enrollment code (24 h). They then log in with
 * SMS OTP and enroll TOTP on first login, which needs that code. Re-running for a not-yet-enrolled admin issues a new code.
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { eq, sql } from 'drizzle-orm'
import { displayNameSchema, maskPhone, normalizeIranMobile } from '@bixyshop/shared'
import { createDb, type Db, type DbLike } from '../db/client'
import { staffMfa, userRoles, users } from '../db/schema'
import { writeAudit } from '../core/audit'
import { grantRole } from '../modules/staff/roles'
import { issueEnrollmentCode } from '../modules/staff/mfa'

export class ProvisionError extends Error {}

export interface ProvisionResult {
  status: 'created' | 'promoted' | 'unchanged'
  userId: string
  phoneMasked: string
  /** One-time TOTP enrollment code; null when the user has already enrolled. */
  enrollmentCode: string | null
}

/** Issues an enrollment code unless the user already has a confirmed authenticator (audited, code never logged). */
export async function enrollmentCodeFor(tx: DbLike, userId: string, source: string): Promise<string | null> {
  const [mfa] = await tx.select({ enrolledAt: staffMfa.enrolledAt }).from(staffMfa).where(eq(staffMfa.userId, userId))
  if (mfa?.enrolledAt) return null
  const code = await issueEnrollmentCode(tx, userId)
  await writeAudit(tx, { actorUserId: null, action: 'auth.mfa.enroll.code_issued', targetType: 'user', targetId: userId, metadata: { source } })
  return code
}

export async function provisionAdmin(db: Db, input: { phone: string; name: string; additional?: boolean }): Promise<ProvisionResult> {
  const phone = normalizeIranMobile(input.phone)
  if (!phone) throw new ProvisionError('invalid Iranian mobile number')
  const parsed = displayNameSchema.safeParse(input.name)
  if (!parsed.success) throw new ProvisionError('--name must be 1-60 characters, without control or bidi characters')
  const name = parsed.data
  const phoneMasked = maskPhone(phone)

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin:provision'))`) // one provisioning at a time
    let [user] = await tx.select().from(users).where(eq(users.phoneE164, phone))
    if (user?.status === 'blocked') throw new ProvisionError('this user is blocked; unblock them first')
    const admins = await tx.select({ userId: userRoles.userId }).from(userRoles).where(eq(userRoles.role, 'super_admin'))
    if (user && admins.some((a) => a.userId === user!.id)) {
      return { status: 'unchanged' as const, userId: user.id, phoneMasked, enrollmentCode: await enrollmentCodeFor(tx, user.id, 'cli') }
    }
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
    const enrollmentCode = await enrollmentCodeFor(tx, user!.id, 'cli')
    return { status: created ? ('created' as const) : ('promoted' as const), userId: user!.id, phoneMasked, enrollmentCode }
  })
}

const USAGE = 'usage: npm run admin:provision -w @bixyshop/api -- --phone 09121234567 --name "Name" [--additional]'

/** Operator-facing lines for a one-time enrollment code (printed once, never logged or stored in clear). */
export const enrollmentCodeLines = (code: string | null) =>
  code
    ? [`One-time enrollment code (valid 24 h, single use): ${code}`, '  Hand it to this person privately; they type it when they enroll their authenticator.']
    : []

/** CLI entry; returns the exit code. Prints the masked phone, the one-time enrollment code and next steps. */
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
      (r.status === 'unchanged'
        ? [`${r.phoneMasked} is already a super_admin; no role changed.`, ...enrollmentCodeLines(r.enrollmentCode)]
        : [
            `super_admin ${r.status === 'created' ? 'created' : 'granted'} for ${r.phoneMasked} (audit event written).`,
            ...enrollmentCodeLines(r.enrollmentCode),
            'Next steps:',
            '  1. Sign in on the website with this mobile number (SMS one-time code).',
            '  2. On first sign-in, enroll an authenticator app (TOTP) with the enrollment code; TOTP is required for every admin session.',
          ]
      ).join('\n'),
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
