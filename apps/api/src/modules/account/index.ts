import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { profileUpdateBody } from '@bixyshop/shared'
import { writeAudit } from '../../core/audit'
import { requireAuth } from '../../core/auth-hooks'
import { users } from '../../db/schema'
import { toSessionUser } from '../auth'

export async function accountRoutes(app: FastifyInstance): Promise<void> {
  // strictObject: any extra field (e.g. phone) is a 422. The phone number is never changeable.
  app.patch('/api/account/profile', { preHandler: requireAuth }, async (req) => {
    const { displayName } = profileUpdateBody.parse(req.body)
    const session = req.session!
    await app.db.update(users).set({ displayName, updatedAt: new Date() }).where(eq(users.id, session.user.id))
    await writeAudit(app.db, {
      actorUserId: session.user.id,
      action: 'account.profile.update',
      targetType: 'user',
      targetId: session.user.id,
      metadata: { fields: ['displayName'] },
      ipHash: req.ipHash,
    })
    return { user: toSessionUser({ ...session, user: { ...session.user, displayName } }) }
  })
}
