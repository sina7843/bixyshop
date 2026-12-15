/**
 * Audited staff admin commands (local operator CLI, F-17). Each writes an audit event and revokes all of the user's
 * sessions:
 *   npm run admin:revoke-role -w @bixyshop/api -- --phone 09121234567 --role support_agent
 *   npm run admin:block       -w @bixyshop/api -- --phone 09121234567
 *   npm run admin:reset-mfa   -w @bixyshop/api -- --phone 09121234567   (clears TOTP, prints a new enrollment code)
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { and, eq } from 'drizzle-orm'
import { ROLES, hasStaffRole, maskPhone, normalizeIranMobile, type Role } from '@bixyshop/shared'
import { createDb, type Db } from '../db/client'
import { staffMfa, userRoles, users } from '../db/schema'
import { writeAudit } from '../core/audit'
import { revokeAllUserSessions } from '../core/sessions'
import { ProvisionError, enrollmentCodeFor, enrollmentCodeLines } from './provision-admin'

const COMMANDS = ['revoke-role', 'block', 'reset-mfa'] as const
type Command = (typeof COMMANDS)[number]

async function findUser(db: Db, rawPhone: string) {
  const phone = normalizeIranMobile(rawPhone)
  if (!phone) throw new ProvisionError('invalid Iranian mobile number')
  const [user] = await db.select().from(users).where(eq(users.phoneE164, phone))
  if (!user) throw new ProvisionError('no user with this phone')
  return user
}

/** Runs one command; returns the operator-facing lines. */
export async function runStaffAdmin(db: Db, command: Command, input: { phone: string; role?: string }): Promise<string[]> {
  const user = await findUser(db, input.phone)
  const masked = maskPhone(user.phoneE164)
  const audit = (action: string, metadata: Record<string, unknown>) =>
    ({ actorUserId: null, action, targetType: 'user', targetId: user.id, metadata: { source: 'cli', ...metadata } }) as const

  return db.transaction(async (tx) => {
    if (command === 'revoke-role') {
      const role = input.role as Role
      if (!ROLES.includes(role) || role === 'customer') throw new ProvisionError(`--role must be one of: ${ROLES.filter((r) => r !== 'customer').join(', ')}`)
      const removed = await tx.delete(userRoles).where(and(eq(userRoles.userId, user.id), eq(userRoles.role, role))).returning()
      if (!removed.length) throw new ProvisionError(`${masked} does not hold ${role}`)
      await writeAudit(tx, audit('admin.role.change', { change: 'revoke', role }))
      await revokeAllUserSessions(tx, user.id)
      return [`${role} revoked for ${masked}; all sessions ended (audit event written).`]
    }
    if (command === 'block') {
      if (user.status === 'blocked') throw new ProvisionError(`${masked} is already blocked`)
      await tx.update(users).set({ status: 'blocked', updatedAt: new Date() }).where(eq(users.id, user.id))
      await writeAudit(tx, audit('admin.user.block', {}))
      await revokeAllUserSessions(tx, user.id)
      return [`${masked} blocked; all sessions ended (audit event written).`]
    }
    // reset-mfa
    const roles = (await tx.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, user.id))).map((r) => r.role)
    if (!hasStaffRole(roles)) throw new ProvisionError(`${masked} has no staff role`)
    await tx.delete(staffMfa).where(eq(staffMfa.userId, user.id))
    await writeAudit(tx, audit('auth.mfa.reset', {}))
    await revokeAllUserSessions(tx, user.id)
    const code = await enrollmentCodeFor(tx, user.id, 'cli')
    return [`TOTP cleared for ${masked}; all sessions ended (audit event written).`, ...enrollmentCodeLines(code)]
  })
}

const USAGE = 'usage: staff-admin.ts <revoke-role --phone 09… --role <role> | block --phone 09… | reset-mfa --phone 09…>'

/** CLI entry; returns the exit code (0 ok, 1 refused or failed, 2 usage). */
export async function main(argv: string[], io: { db?: Db; log?: (s: string) => void; error?: (s: string) => void } = {}): Promise<number> {
  const log = io.log ?? console.log
  const error = io.error ?? console.error
  const [command, ...rest] = argv
  let values: { phone?: string; role?: string }
  try {
    values = parseArgs({ args: rest, options: { phone: { type: 'string' }, role: { type: 'string' } } }).values
  } catch (e) {
    error(`${(e as Error).message}\n${USAGE}`)
    return 2
  }
  if (!COMMANDS.includes(command as Command) || !values.phone || (command === 'revoke-role') !== !!values.role) {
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
    log((await runStaffAdmin(db, command as Command, { phone: values.phone, role: values.role })).join('\n'))
    return 0
  } catch (e) {
    error(e instanceof ProvisionError ? `refused: ${e.message}` : `failed: ${(e as Error).message}`)
    return 1
  } finally {
    await close()
  }
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
if (invokedDirectly) process.exitCode = await main(process.argv.slice(2))
