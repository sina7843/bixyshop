import type { DbLike } from '../db/client'
import { auditEvents } from '../db/schema'
import { redact } from './redact'

/** Known actions (free text is allowed for later stages, but prefer adding here). */
export type AuditAction =
  | 'auth.login.success'
  | 'auth.login.failure'
  | 'auth.logout'
  | 'auth.rate_limited'
  | 'auth.mfa.enroll.start'
  | 'auth.mfa.enroll.confirm'
  | 'auth.mfa.enroll.refused'
  | 'auth.mfa.enroll.code_issued'
  | 'auth.mfa.verify.success'
  | 'auth.mfa.verify.failure'
  | 'dev_inbox.pin.failure'
  | 'admin.provision'
  | 'admin.role.change'
  | 'account.profile.update'
  | (string & {})

export interface AuditInput {
  actorUserId?: string | null
  action: AuditAction
  targetType?: string | null
  targetId?: string | null
  metadata?: Record<string, unknown>
  ipHash?: string | null
}

/** Appends an audit event; metadata is redacted (no codes/tokens/secrets, phones masked). */
export async function writeAudit(db: DbLike, e: AuditInput): Promise<void> {
  await db.insert(auditEvents).values({
    actorUserId: e.actorUserId ?? null,
    action: e.action,
    targetType: e.targetType ?? null,
    targetId: e.targetId ?? null,
    metadata: (redact(e.metadata ?? {}) as Record<string, unknown>) ?? {},
    ipHash: e.ipHash ?? null,
  })
}
