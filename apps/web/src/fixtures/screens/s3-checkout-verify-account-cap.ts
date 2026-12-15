// Design fixture: pages/source/stage3/VerifyTotalMobile.dc.html + VerifyTotalDesktop.dc.html (mode "total").
import base, { type AccountTotal } from './s3-checkout-verify-cart-cap'

export default {
  ...base,
  level: {
    ...base.level,
    reason: 'با این سبد، مجموع خریدهای حسابتان به سقف تعیین‌شده می‌رسد (سقف نمونه). خریدهای بعدی تا احراز متوقف می‌شوند.',
  },
  accountTotal: {
    cap: 20000000,
    capNote: '(نمونه)',
    previousLabel: 'خریدهای قبلی (از ابتدای عضویت)',
    previous: 18700000,
    previousPercent: 92,
    cart: 1652880,
    cartPercent: 8,
    sum: 20352880,
  } as AccountTotal | null,
}
