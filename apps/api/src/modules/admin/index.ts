import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { STAFF_ROLES, canOnCustomer, isStaffRole, maskPhone, normalizeIranMobile, staffInviteBody, staffRoleBody, toLocalMobile, type Permission, type Role } from '@bixyshop/shared'
import { requirePermission, requireStaff } from '../../core/auth-hooks'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { revokeAllUserSessions } from '../../core/sessions'
import type { DbLike } from '../../db/client'
import { staffMfa, userRoles, users } from '../../db/schema'
import { enrollmentCodeFor } from '../../cli/provision-admin'
import { grantRole } from '../staff/roles'

/** Full phone only for staff who act on customer money or identity (canOnCustomer 'fullPhone'); others get 0912***6789. */
export const adminPhone = (phoneE164: string, permissions: readonly Permission[]) =>
  canOnCustomer(permissions, 'fullPhone') ? toLocalMobile(phoneE164) : maskPhone(phoneE164)

// ponytail: fixed first page of 200 users; add cursor pagination + search when the admin users screen needs it.
const USERS_PAGE = 200

const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}

/**
 * BIXY-07 staff management (F-UI-01): the HTTP twin of the F-17 CLI (provision, block, reset-mfa), `settings` only.
 * One staff member at a time (the provisioning lock), never on yourself, never removing the last active super_admin.
 * Every change revokes the target's sessions, so new privileges need a fresh OTP + TOTP login.
 */
async function lockStaffTarget(tx: DbLike, req: FastifyRequest, id: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin:provision'))`)
  if (id === req.session!.user.id) throw new AppError('CONFLICT', { details: { reason: 'SELF_ACTION' } })
  const [u] = await tx.select().from(users).where(eq(users.id, id))
  const roles = (await tx.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, id))).map((r) => r.role)
  if (!u || !roles.some(isStaffRole)) throw new AppError('NOT_FOUND')
  return { u, roles }
}
async function assertNotLastAdmin(tx: DbLike, userId: string, roles: Role[]) {
  if (!roles.includes('super_admin')) return
  const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from user_roles r join users u on u.id = r.user_id where r.role = 'super_admin' and u.status = 'active' and u.id <> ${userId}`)).rows as [{ n: number }]
  if (n === 0) throw new AppError('CONFLICT', { details: { reason: 'LAST_SUPER_ADMIN' } })
}

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/admin/me', { preHandler: requireStaff }, async (req) => {
    const s = req.session!
    return {
      user: {
        id: s.user.id,
        phone: toLocalMobile(s.user.phoneE164),
        displayName: s.user.displayName,
        roles: s.user.roles,
        permissions: s.user.permissions,
        isStaff: s.user.isStaff,
        mfaVerified: s.mfaVerifiedAt != null,
        mfaEnrolled: s.user.mfaEnrolled,
      },
    }
  })

  app.get('/api/admin/users', { preHandler: requirePermission('settings') }, async (req) => {
    const perms = req.session!.user.permissions
    const rows = await app.db.select().from(users).orderBy(desc(users.createdAt)).limit(USERS_PAGE)
    const roles = rows.length
      ? await app.db.select().from(userRoles).where(inArray(userRoles.userId, rows.map((u) => u.id)))
      : []
    const byUser = new Map<string, Role[]>()
    for (const r of roles) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r.role])
    return {
      users: rows.map((u) => ({
        id: u.id,
        phone: adminPhone(u.phoneE164, perms),
        displayName: u.displayName,
        status: u.status,
        roles: byUser.get(u.id) ?? [],
        createdAt: u.createdAt.toISOString(),
      })),
    }
  })

  // ---- BIXY-07 staff ------------------------------------------------------------------------------------------

  const settings = { preHandler: requirePermission('settings') }
  const actor = (req: FastifyRequest) => ({ actorUserId: req.session!.user.id, ipHash: req.ipHash })

  /** Colleagues: roles, status (active / invited = TOTP not enrolled yet / blocked) and today's audited actions (Tehran). */
  app.get('/api/admin/staff', settings, async () => {
    const rows = await app.db.execute<{ id: string; phone: string; name: string | null; status: string; roles: Role[]; enrolled: boolean; today: number }>(sql`
      select u.id, u.phone_e164 as phone, u.display_name as name, u.status::text as status,
        array_agg(r.role::text order by r.role) as roles,
        exists (select 1 from staff_mfa m where m.user_id = u.id and m.enrolled_at is not null) as enrolled,
        (select count(*)::int from audit_events a where a.actor_user_id = u.id
          and (a.created_at at time zone 'Asia/Tehran')::date = (now() at time zone 'Asia/Tehran')::date) as today
      from users u join user_roles r on r.user_id = u.id
      where r.role <> 'customer'
      group by u.id order by u.created_at`)
    // The staff list is for the super admin (`settings`), who holds fullPhone; the phone is shown like the CLI masks it.
    return { staff: rows.rows.map((s) => ({ id: s.id, phone: maskPhone(s.phone), name: s.name, status: s.status === 'blocked' ? 'blocked' : s.enrolled ? 'active' : 'invited', roles: s.roles, today: s.today })) }
  })

  /** Invite: the phone becomes staff with one fixed role; they sign in with OTP and enrol TOTP with the code returned once. */
  app.post('/api/admin/staff/invitations', settings, async (req, reply) => {
    const b = staffInviteBody.parse(req.body)
    const phone = normalizeIranMobile(b.phone)
    if (!phone) throw new AppError('INVALID_PHONE')
    const out = await app.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin:provision'))`)
      let [u] = await tx.select().from(users).where(eq(users.phoneE164, phone))
      if (u?.status === 'blocked') throw new AppError('CONFLICT', { details: { reason: 'USER_BLOCKED' } })
      if (u && (await tx.select().from(userRoles).where(and(eq(userRoles.userId, u.id), ne(userRoles.role, 'customer')))).length) throw new AppError('CONFLICT', { details: { reason: 'ALREADY_STAFF' } })
      const created = !u
      if (u) await tx.update(users).set({ displayName: b.name, updatedAt: new Date() }).where(eq(users.id, u.id))
      else [u] = await tx.insert(users).values({ phoneE164: phone, displayName: b.name }).returning()
      await grantRole(tx, { userId: u!.id, role: b.role, actorUserId: req.session!.user.id, source: 'admin', ipHash: req.ipHash })
      await writeAudit(tx, { ...actor(req), action: 'admin.staff.invite', targetType: 'user', targetId: u!.id, metadata: { role: b.role, created } })
      return { id: u!.id, code: await enrollmentCodeFor(tx, u!.id, 'admin') }
    })
    // The enrollment code is shown once to the inviting admin (never SMSed, never logged); they hand it over privately.
    return reply.status(201).send({ staff: { id: out.id, phone: maskPhone(phone), role: b.role }, enrollmentCode: out.code })
  })

  app.patch<{ Params: { id: string } }>('/api/admin/staff/:id', settings, async (req) => {
    const { role } = staffRoleBody.parse(req.body)
    const id = uuidParam(req.params.id)
    return app.db.transaction(async (tx) => {
      const { roles } = await lockStaffTarget(tx, req, id)
      const before = roles.filter(isStaffRole)
      if (before.length === 1 && before[0] === role) return { staff: { id, roles: before } }
      if (role !== 'super_admin') await assertNotLastAdmin(tx, id, roles)
      await tx.delete(userRoles).where(and(eq(userRoles.userId, id), inArray(userRoles.role, STAFF_ROLES as Role[])))
      await tx.insert(userRoles).values({ userId: id, role })
      await revokeAllUserSessions(tx, id)
      await writeAudit(tx, { ...actor(req), action: 'admin.role.change', targetType: 'user', targetId: id, metadata: { change: 'set', before, after: [role], source: 'admin' } })
      return { staff: { id, roles: [role] } }
    })
  })

  app.post<{ Params: { id: string } }>('/api/admin/staff/:id/deactivate', settings, async (req) => {
    const id = uuidParam(req.params.id)
    return app.db.transaction(async (tx) => {
      const { u, roles } = await lockStaffTarget(tx, req, id)
      if (u.status === 'blocked') throw new AppError('CONFLICT', { details: { reason: 'ALREADY_BLOCKED' } })
      await assertNotLastAdmin(tx, id, roles)
      await tx.update(users).set({ status: 'blocked', updatedAt: new Date() }).where(eq(users.id, id))
      await revokeAllUserSessions(tx, id)
      await writeAudit(tx, { ...actor(req), action: 'admin.user.block', targetType: 'user', targetId: id, metadata: { source: 'admin', roles } })
      return { staff: { id, status: 'blocked' } }
    })
  })

  app.post<{ Params: { id: string } }>('/api/admin/staff/:id/reset-mfa', settings, async (req) => {
    const id = uuidParam(req.params.id)
    return app.db.transaction(async (tx) => {
      await lockStaffTarget(tx, req, id)
      await tx.delete(staffMfa).where(eq(staffMfa.userId, id))
      await revokeAllUserSessions(tx, id)
      await writeAudit(tx, { ...actor(req), action: 'auth.mfa.reset', targetType: 'user', targetId: id, metadata: { source: 'admin' } })
      return { staff: { id }, enrollmentCode: await enrollmentCodeFor(tx, id, 'admin') }
    })
  })
}
