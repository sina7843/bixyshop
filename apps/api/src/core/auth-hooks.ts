import type { FastifyRequest } from 'fastify'
import type { Permission } from '@bixyshop/shared'
import { AppError } from './errors'
import type { SessionContext } from './sessions'

/** Route preHandlers. Usage: `{ preHandler: requireAuth }`, `{ preHandler: requirePermission('settings') }`. */

export async function requireAuth(req: FastifyRequest): Promise<void> {
  if (!req.session) throw new AppError('UNAUTHENTICATED')
}

function assertStaff(session: SessionContext | null): asserts session is SessionContext {
  if (!session) throw new AppError('UNAUTHENTICATED')
  if (!session.user.isStaff || session.kind !== 'staff') throw new AppError('FORBIDDEN')
  if (!session.mfaVerifiedAt) throw new AppError('MFA_REQUIRED')
}

/** Staff role + staff session + MFA verified in this session. */
export async function requireStaff(req: FastifyRequest): Promise<void> {
  assertStaff(req.session)
}

/** Includes requireStaff. */
export function requirePermission(permission: Permission) {
  return async function requirePermissionHook(req: FastifyRequest): Promise<void> {
    assertStaff(req.session)
    if (!req.session.user.permissions.includes(permission)) throw new AppError('FORBIDDEN')
  }
}
