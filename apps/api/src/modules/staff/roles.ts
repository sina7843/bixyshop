import type { Role } from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { userRoles } from '../../db/schema'
import { writeAudit } from '../../core/audit'
import { revokeAllUserSessions } from '../../core/sessions'

/**
 * The only code path that grants roles (used by the provisioning CLI and, since BIXY-07, the `settings`-only staff endpoints in modules/admin).
 * Revokes the user's sessions so new privileges need a fresh login (staff session + TOTP). Returns false if already held.
 */
export async function grantRole(
  db: DbLike,
  input: { userId: string; role: Role; actorUserId: string | null; source: string; ipHash?: string | null },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const added = await tx.insert(userRoles).values({ userId: input.userId, role: input.role }).onConflictDoNothing().returning()
    if (!added.length) return false
    await revokeAllUserSessions(tx, input.userId)
    await writeAudit(tx, {
      actorUserId: input.actorUserId,
      action: 'admin.role.change',
      targetType: 'user',
      targetId: input.userId,
      metadata: { change: 'grant', role: input.role, source: input.source },
      ipHash: input.ipHash ?? null,
    })
    return true
  })
}
