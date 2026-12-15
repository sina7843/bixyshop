import { z } from 'zod'
import { toLatinDigits } from './digits'
import { normalizeIranMobile } from './phone'
import { ERROR_CODES } from './errors'
import { PERMISSIONS, ROLES } from './rbac'

/** Accepts any supported spelling and outputs +989XXXXXXXXX. Invalid → issue with message 'INVALID_PHONE'. */
export const phoneSchema = z
  .string()
  .max(32)
  .transform((v, ctx) => {
    const e164 = normalizeIranMobile(v)
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'INVALID_PHONE' })
      return z.NEVER
    }
    return e164
  })

const digitCode = (pattern: RegExp) =>
  z.string().trim().max(16).transform(toLatinDigits).pipe(z.string().regex(pattern))

// OTP length is configurable (OTP_LENGTH, default 6, minimum 6 outside tests), so the schema accepts 4–8 digits; the server checks the exact length.
export const otpCodeSchema = digitCode(/^\d{4,8}$/)
export const totpCodeSchema = digitCode(/^\d{6}$/)

export const otpRequestBody = z.object({ phone: phoneSchema })
export const otpRequestResponse = z.object({
  challengeId: z.uuid(),
  expiresIn: z.number().int(),
  resendIn: z.number().int(),
  length: z.number().int(),
})

export const otpVerifyBody = z.object({ challengeId: z.uuid(), phone: phoneSchema, code: otpCodeSchema })

export const sessionUserSchema = z.object({
  id: z.uuid(),
  phone: z.string(),
  displayName: z.string().nullable(),
  roles: z.array(z.enum(ROLES)),
  permissions: z.array(z.enum(PERMISSIONS)),
  isStaff: z.boolean(),
  mfaVerified: z.boolean(),
  mfaEnrolled: z.boolean(),
})
export type SessionUser = z.infer<typeof sessionUserSchema>

export const otpVerifyResponse = z.object({ user: sessionUserSchema, csrfToken: z.string(), mfaRequired: z.boolean() })
export const meResponse = z.object({ user: sessionUserSchema.nullable(), csrfToken: z.string().nullable() })

/** Control characters, and format characters except ZWNJ U+200C (covers ZWSP and the bidi controls U+202A–202E, U+2066–2069). */
const BAD_NAME_CHAR = /(?!\u200c)[\p{Cc}\p{Cf}]/u
/** Display name: trimmed, 1–60 chars, NFC; bad characters → issue with message 'INVALID_DISPLAY_NAME'. */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((v) => !BAD_NAME_CHAR.test(v), { message: 'INVALID_DISPLAY_NAME' })
  .transform((v) => v.normalize('NFC'))

export const profileUpdateBody = z.strictObject({ displayName: displayNameSchema })
export const profileUpdateResponse = z.object({ user: sessionUserSchema })

/** First enrollment needs the one-time code the operator got from the provisioning CLI. */
export const mfaEnrollStartBody = z.object({ enrollmentCode: z.string().trim().max(64).optional() })
export const mfaEnrollStartResponse = z.object({ otpauthUrl: z.string(), secretBase32: z.string() })
export const mfaCodeBody = z.object({ code: totpCodeSchema })
export const okResponse = z.object({ ok: z.literal(true) })

export const devSmsInboxQuery = z.object({ phone: phoneSchema })
export const devSmsInboxResponse = z.object({
  message: z
    .object({ phone: z.string(), template: z.string(), body: z.string(), createdAt: z.string() })
    .nullable(),
})

export const adminUsersResponse = z.object({
  users: z.array(
    z.object({
      id: z.uuid(),
      phone: z.string(), // masked 0912***6789
      displayName: z.string().nullable(),
      status: z.enum(['active', 'blocked']),
      roles: z.array(z.enum(ROLES)),
      createdAt: z.string(),
    }),
  ),
})

export const errorResponse = z.object({
  errorCode: z.enum(ERROR_CODES),
  messageFa: z.string(),
  requestId: z.string(),
  details: z.unknown().optional(),
  retryAfter: z.number().optional(),
})

export type OtpRequestBody = z.input<typeof otpRequestBody>
export type OtpRequestResponse = z.infer<typeof otpRequestResponse>
export type OtpVerifyBody = z.input<typeof otpVerifyBody>
export type OtpVerifyResponse = z.infer<typeof otpVerifyResponse>
export type MeResponse = z.infer<typeof meResponse>
export type MfaEnrollStartResponse = z.infer<typeof mfaEnrollStartResponse>
export type AdminUsersResponse = z.infer<typeof adminUsersResponse>
