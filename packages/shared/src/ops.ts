// BIXY-07 admin operations: staff management, modules and emergency switches, vendor onboarding, reports.
import { z } from 'zod'
import { displayNameSchema } from './auth-schemas'
import { STAFF_ROLES, type StaffRole } from './rbac'

export const staffRoleSchema = z.enum(STAFF_ROLES as [StaffRole, ...StaffRole[]])

/** Invite: an Iranian mobile (normalised on the server), a display name and one fixed role (D-07-1: no custom roles). */
export const staffInviteBody = z.object({ phone: z.string().min(10).max(20), name: displayNameSchema, role: staffRoleSchema })
export const staffRoleBody = z.object({ role: staffRoleSchema })

/**
 * Modules page (s5-admin-modules). Referral and loyalty have no business rules yet, so the server keeps them off.
 * The emergency switches (PRD §15.8): `salePaused` closes sale everywhere (store, quote, checkout, payment start),
 * `checkoutPaused` keeps the store browsable but refuses new orders and payment starts. Paid orders keep moving.
 */
export const FUTURE_MODULES = ['referral', 'loyalty'] as const
export const modulesBody = z.object({
  referral: z.boolean().optional(),
  loyalty: z.boolean().optional(),
  salePaused: z.boolean().optional(),
  checkoutPaused: z.boolean().optional(),
  reason: z.string().trim().min(3).max(300),
})

export const VENDOR_KINDS = ['payment', 'sms', 'kyc', 'chat', 'hosting', 'supplier', 'email'] as const
export type VendorKind = (typeof VENDOR_KINDS)[number]
/** Kinds the production launch gate needs an approved, Iran-tested vendor for (PRD §14 phase 0). */
export const LAUNCH_VENDOR_KINDS = ['payment', 'sms', 'kyc', 'hosting'] as const satisfies readonly VendorKind[]
export const VENDOR_STATUSES = ['candidate', 'evaluating', 'approved', 'rejected'] as const
const ref = z.string().trim().min(2).max(300)
export const vendorBody = z.object({
  kind: z.enum(VENDOR_KINDS),
  name: z.string().trim().min(2).max(80),
  status: z.enum(['candidate', 'evaluating', 'rejected']).default('candidate'),
  contractRef: ref.nullish(),
  evidenceRef: ref.nullish(),
  iranE2eTestedAt: z.iso.datetime({ offset: true }).nullish(),
  note: z.string().trim().max(500).nullish(),
})
/** Any edit; status only when given (an edit of an approved row sends it back to evaluating). */
export const vendorPatchBody = vendorBody.omit({ kind: true, name: true, status: true }).partial().extend({ status: z.enum(['candidate', 'evaluating', 'rejected']).optional() })

/** Tehran calendar dates (YYYY-MM-DD, Gregorian on the wire; the UI shows Jalali). `to` is inclusive. */
const day = z.iso.date() // a real calendar day: 2026-02-30 or 2026-13-01 is VALIDATION_FAILED, never a SQL error
export const reportQuery = z.object({
  from: day.optional(),
  to: day.optional(),
  range: z.enum(['today', 'week', 'month']).optional(),
  group: z.enum(['game', 'package', 'batch']).default('package'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  format: z.enum(['json', 'csv']).default('json'),
})
