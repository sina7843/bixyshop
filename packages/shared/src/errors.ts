export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'INVALID_PHONE',
  'RATE_LIMITED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'OTP_USED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'CSRF_FAILED',
  'MFA_REQUIRED',
  'MFA_INVALID',
  'MFA_ALREADY_ENROLLED',
  'MFA_NOT_ENROLLED',
  'USER_BLOCKED',
  'NOT_FOUND',
  'INTERNAL_ERROR',
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

/** Persian messages in the design-system wording: direct, no «لطفاً», no «!». */
export const ERROR_MESSAGES_FA: Record<ErrorCode, string> = {
  VALIDATION_FAILED: 'اطلاعات واردشده را بررسی کنید.',
  INVALID_PHONE: 'شماره موبایل ایرانی معتبر وارد کنید، مثل ۰۹۱۲۱۲۳۴۵۶۷.',
  RATE_LIMITED: 'تعداد درخواست‌ها زیاد است. کمی بعد دوباره امتحان کنید.',
  OTP_INVALID: 'کد واردشده درست نیست.',
  OTP_EXPIRED: 'کد منقضی شده است. کد تازه بگیرید.',
  OTP_USED: 'این کد قبلاً استفاده شده است. کد تازه بگیرید.',
  UNAUTHENTICATED: 'وارد حساب خود شوید.',
  FORBIDDEN: 'دسترسی به این بخش را ندارید.',
  CSRF_FAILED: 'صفحه را دوباره بارگذاری کنید و دوباره امتحان کنید.',
  MFA_REQUIRED: 'ورود دومرحله‌ای را کامل کنید.',
  MFA_INVALID: 'کد ورود دومرحله‌ای درست نیست.',
  MFA_ALREADY_ENROLLED: 'ورود دومرحله‌ای قبلاً فعال شده است.',
  MFA_NOT_ENROLLED: 'اول ورود دومرحله‌ای را فعال کنید.',
  USER_BLOCKED: 'حساب شما مسدود است. با پشتیبانی تماس بگیرید.',
  NOT_FOUND: 'موردی پیدا نشد.',
  INTERNAL_ERROR: 'خطایی رخ داد. کمی بعد دوباره امتحان کنید.',
}

export interface ApiErrorBody {
  errorCode: ErrorCode
  messageFa: string
  requestId: string
  details?: unknown
  retryAfter?: number
}
