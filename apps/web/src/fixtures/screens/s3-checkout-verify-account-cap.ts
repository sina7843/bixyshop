// Design fixture: pages/source/stage3/VerifyTotalMobile.dc.html + VerifyTotalDesktop.dc.html (mode "total").
import base, { type AccountTotal } from './s3-checkout-verify-cart-cap'

export default {
  ...base,
  level: {
    ...base.level,
    reason: 'با این سبد، مجموع خریدهای حسابتان به سقف تعیین‌شده می‌رسد (سقف نمونه). خریدهای بعدی تا احراز متوقف می‌شوند.',
  },
  accountTotal: {
    // D24: the account cap of an unverified customer (s5-admin-limits-levels): 10,000,000. Percents are shares of sum.
    cap: 10000000,
    capNote: '(نمونه)',
    previousLabel: 'خریدهای قبلی (از ابتدای عضویت)',
    previous: 9700000,
    previousPercent: 85,
    cart: 1652880,
    cartPercent: 15,
    sum: 11352880,
  } as AccountTotal | null,
}
