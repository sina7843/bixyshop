import type { FastifyError, FastifyInstance } from 'fastify'
import { ERROR_MESSAGES_FA, type ApiErrorBody, type ErrorCode } from '@bixyshop/shared'
import { loggableError } from './redact'

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 422,
  INVALID_PHONE: 422,
  INVALID_DISPLAY_NAME: 422,
  RATE_LIMITED: 429,
  OTP_INVALID: 401,
  OTP_EXPIRED: 401,
  OTP_USED: 401,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  CSRF_FAILED: 403,
  MFA_REQUIRED: 403,
  MFA_INVALID: 401,
  MFA_ALREADY_ENROLLED: 409,
  MFA_NOT_ENROLLED: 409,
  MFA_ENROLL_PENDING: 409,
  MFA_ENROLL_CODE_INVALID: 403,
  USER_BLOCKED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  APPROVAL_REQUIRED: 409,
  SEPARATION_OF_DUTIES: 403,
  FIELD_TYPE_BLOCKED: 422,
  FIELDS_INVALID: 422,
  OUT_OF_STOCK: 409,
  ORDER_DISPUTED: 409,
  WALLET_INSUFFICIENT: 409,
  PRICING_INVALID: 422,
  MARGIN_FLOOR: 409,
  NOT_PURCHASABLE: 409,
  QUOTE_EXPIRED: 409,
  QUOTE_INVALID: 409,
  QUOTE_CONFIRMATION_REQUIRED: 409,
  INVALID_NATIONAL_CODE: 422,
  KYC_REQUIRED: 409,
  KYC_REVIEW_REQUIRED: 409,
  KYC_REQUEST_OPEN: 409,
  KYC_LEVEL_NOT_ALLOWED: 409,
  CALLBACK_INVALID: 401,
  PAYMENT_UNAVAILABLE: 503,
  CODE_ALREADY_SHOWN: 409,
  CHECKOUT_PAUSED: 503,
  INTERNAL_ERROR: 500,
}

/** Throw from any handler or hook; the error handler renders `{ errorCode, messageFa, requestId, details?, retryAfter? }`. */
export class AppError extends Error {
  readonly statusCode: number
  readonly details: unknown
  readonly retryAfter: number | undefined
  constructor(
    readonly errorCode: ErrorCode,
    opts: { status?: number; details?: unknown; retryAfter?: number } = {},
  ) {
    super(errorCode)
    this.statusCode = opts.status ?? STATUS[errorCode] ?? 400
    this.details = opts.details
    this.retryAfter = opts.retryAfter
  }
}

interface ZodLikeError {
  name: string
  issues: { path: PropertyKey[]; code: string; message: string }[]
}
const isZodError = (e: unknown): e is ZodLikeError =>
  typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'ZodError' && Array.isArray((e as ZodLikeError).issues)

function body(errorCode: ErrorCode, requestId: string, extra: Partial<ApiErrorBody> = {}): ApiErrorBody {
  return { errorCode, messageFa: ERROR_MESSAGES_FA[errorCode], requestId, ...extra }
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: unknown, req, reply) => {
    if (err instanceof AppError) {
      if (err.retryAfter !== undefined) reply.header('retry-after', String(err.retryAfter))
      const extra: Partial<ApiErrorBody> = {}
      if (err.details !== undefined) extra.details = err.details
      if (err.retryAfter !== undefined) extra.retryAfter = err.retryAfter
      return reply.status(err.statusCode).send(body(err.errorCode, req.id, extra))
    }
    if (isZodError(err)) {
      // A schema may name its own error code as the issue message (INVALID_PHONE, INVALID_DISPLAY_NAME).
      const named = err.issues.find((i) => i.message === 'INVALID_PHONE' || i.message === 'INVALID_DISPLAY_NAME' || i.message === 'INVALID_NATIONAL_CODE')
      const code: ErrorCode = (named?.message as ErrorCode | undefined) ?? 'VALIDATION_FAILED'
      const details = err.issues.map((i) => ({ path: i.path.map(String).join('.'), code: i.code, message: i.message }))
      return reply.status(422).send(body(code, req.id, { details }))
    }
    const fe = err as FastifyError
    if (typeof fe.statusCode === 'number' && fe.statusCode >= 400 && fe.statusCode < 500) {
      // Malformed JSON, unsupported media type, body too large, …
      return reply.status(fe.statusCode).send(body('VALIDATION_FAILED', req.id))
    }
    req.log.error({ err: loggableError(err) }, 'unhandled error')
    return reply.status(500).send(body('INTERNAL_ERROR', req.id))
  })

  app.setNotFoundHandler((req, reply) => reply.status(404).send(body('NOT_FOUND', req.id)))
}
