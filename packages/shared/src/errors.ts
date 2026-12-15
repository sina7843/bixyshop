export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'INVALID_PHONE',
  'INVALID_DISPLAY_NAME',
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
  'MFA_ENROLL_PENDING',
  'MFA_ENROLL_CODE_INVALID',
  'USER_BLOCKED',
  'NOT_FOUND',
  'CONFLICT',
  'APPROVAL_REQUIRED',
  'SEPARATION_OF_DUTIES',
  'FIELD_TYPE_BLOCKED',
  'FIELDS_INVALID',
  'OUT_OF_STOCK',
  'PRICING_INVALID',
  'MARGIN_FLOOR',
  'NOT_PURCHASABLE',
  'QUOTE_EXPIRED',
  'QUOTE_INVALID',
  'QUOTE_CONFIRMATION_REQUIRED',
  'INTERNAL_ERROR',
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

/** Persian messages in the design-system wording: direct, no «لطفاً», no «!». */
export const ERROR_MESSAGES_FA: Record<ErrorCode, string> = {
  VALIDATION_FAILED: 'اطلاعات واردشده را بررسی کنید.',
  // Phones are written in Latin digits (F-12); the web wraps the number in <bdi dir="ltr">.
  INVALID_PHONE: 'شماره موبایل ایرانی معتبر وارد کنید، مثل 09121234567.',
  INVALID_DISPLAY_NAME: 'نام فقط می‌تواند حروف، فاصله و نیم‌فاصله داشته باشد.',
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
  MFA_ENROLL_PENDING: 'فعال‌سازی ورود دومرحله‌ای همین حالا شروع شده است. چند دقیقه بعد دوباره امتحان کنید.',
  MFA_ENROLL_CODE_INVALID: 'کد فعال‌سازی درست نیست یا منقضی شده است. از مدیر کد تازه بگیرید.',
  USER_BLOCKED: 'حساب شما مسدود است. با پشتیبانی تماس بگیرید.',
  NOT_FOUND: 'موردی پیدا نشد.',
  CONFLICT: 'این مورد با اطلاعات فعلی جور نیست. صفحه را تازه کنید و دوباره بررسی کنید.',
  APPROVAL_REQUIRED: 'این بسته تا تأیید کامل تأمین‌کننده، ناشر و درگاه پرداخت قابل فروش نیست.',
  SEPARATION_OF_DUTIES: 'کسی که بررسی را ثبت کرده نمی‌تواند خودش آن را تأیید کند.',
  FIELD_TYPE_BLOCKED: 'فیلد «رمز» فعلاً پذیرفته نمی‌شود؛ رمز اکانت بازی جمع‌آوری یا ذخیره نمی‌شود.',
  FIELDS_INVALID: 'اطلاعات اکانت را بررسی کنید.',
  OUT_OF_STOCK: 'موجودی کافی نیست.',
  PRICING_INVALID: 'فرمول قیمت درست نیست؛ با این پارامترها قیمتی منتشر نمی‌شود.',
  MARGIN_FLOOR: 'حاشیه‌ی سود از کف مجاز کمتر است. پارامترها را عوض کنید یا برای تأیید نفر دوم بفرستید.',
  NOT_PURCHASABLE: 'این بسته الان قابل خرید نیست.',
  QUOTE_EXPIRED: 'مهلت این قیمت تمام شده است. قیمت تازه را ببینید و تأیید کنید.',
  QUOTE_INVALID: 'این پیش‌فاکتور معتبر نیست. دوباره قیمت بگیرید.',
  QUOTE_CONFIRMATION_REQUIRED: 'قیمت عوض شده است. قیمت تازه را تأیید کنید.',
  INTERNAL_ERROR: 'خطایی رخ داد. کمی بعد دوباره امتحان کنید.',
}

export interface ApiErrorBody {
  errorCode: ErrorCode
  messageFa: string
  requestId: string
  details?: unknown
  retryAfter?: number
}
