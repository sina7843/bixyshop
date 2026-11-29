import type { FastifyInstance, FastifyRequest } from 'fastify'
import { mfaCodeBody } from '@bixyshop/shared'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { markSessionMfaVerified } from '../../core/sessions'
import { checkCode, startEnrollment } from './mfa'

export { grantRole } from './roles'

/** Staff role on a staff session; MFA not required yet (these routes are how it gets verified). */
async function requireStaffSession(req: FastifyRequest): Promise<void> {
  if (!req.session) throw new AppError('UNAUTHENTICATED')
  if (!req.session.user.isStaff || req.session.kind !== 'staff') throw new AppError('FORBIDDEN')
}

/** Staff TOTP: enroll start/confirm and per-login verify. A passing code marks this session MFA-verified. */
export async function staffRoutes(app: FastifyInstance): Promise<void> {
  const key = app.config.MFA_ENCRYPTION_KEY
  const opts = { preHandler: requireStaffSession }

  app.post('/api/auth/mfa/enroll/start', opts, async (req) => {
    const s = req.session!
    const out = await startEnrollment(app.db, key, s.user)
    await writeAudit(app.db, { actorUserId: s.user.id, action: 'auth.mfa.enroll.start', targetType: 'user', targetId: s.user.id, ipHash: req.ipHash })
    return out
  })

  for (const [path, mode, action] of [
    ['/api/auth/mfa/enroll/confirm', 'confirm', 'auth.mfa.enroll.confirm'],
    ['/api/auth/mfa/verify', 'verify', 'auth.mfa.verify.success'],
  ] as const) {
    app.post(path, opts, async (req) => {
      const s = req.session!
      const { code } = mfaCodeBody.parse(req.body)
      await checkCode(app.db, key, { userId: s.user.id, ipHash: req.ipHash }, code, mode)
      await markSessionMfaVerified(app.db, s.id)
      await writeAudit(app.db, { actorUserId: s.user.id, action, targetType: 'user', targetId: s.user.id, ipHash: req.ipHash })
      return { ok: true as const }
    })
  }
}
