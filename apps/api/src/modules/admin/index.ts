import type { FastifyInstance } from 'fastify'
import { desc, inArray } from 'drizzle-orm'
import { canOnCustomer, maskPhone, toLocalMobile, type Permission, type Role } from '@bixyshop/shared'
import { requirePermission, requireStaff } from '../../core/auth-hooks'
import { userRoles, users } from '../../db/schema'

/** Full phone only for staff who act on customer money or identity (canOnCustomer 'fullPhone'); others get 0912***6789. */
export const adminPhone = (phoneE164: string, permissions: readonly Permission[]) =>
  canOnCustomer(permissions, 'fullPhone') ? toLocalMobile(phoneE164) : maskPhone(phoneE164)

// ponytail: fixed first page of 200 users; add cursor pagination + search when the admin users screen needs it.
const USERS_PAGE = 200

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
}
