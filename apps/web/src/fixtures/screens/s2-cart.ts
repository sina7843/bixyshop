// Sample data of pages/source/stage2/CartMobile.dc.html and CartDesktop.dc.html.
// F-IMG-01: each row its game's store icon (sample art, dev/staging only).
const pubg = 'Games/pubg-mobile-store-icon.png'
const freeFire = 'Games/free-fire-store-icon.png'

export default {
  cartCount: 3,
  subtitle: '۳ ردیف، یک پرداخت. هر ردیف یک بسته برای یک اکانت است.',
  rows: [
    { id: 1, slug: 'pubg-mobile', game: 'PUBG Mobile', pkg: '325 یوسی', cover: pubg, fields: [{ label: 'آی‌دی بازی', value: '5123456789', ltr: true }], price: 639120 },
    {
      id: 2,
      slug: 'pubg-mobile',
      game: 'PUBG Mobile',
      pkg: '325 یوسی',
      cover: pubg,
      fields: [{ label: 'آی‌دی بازی', value: '5198700112', ltr: true }],
      price: 651460,
      oldPrice: 639120,
      priceChanged: true,
    },
    { id: 3, slug: 'free-fire', game: 'Free Fire', pkg: '520 الماس', cover: freeFire, fields: [{ label: 'آی‌دی بازی', value: '884120931', ltr: true }], price: 412300 },
  ],
  // V-04 staging state `?state=login`: a login-delivery row; the server sends «رمز» masked, never the value.
  loginRow: { id: 4, slug: 'pubg-mobile', game: 'PUBG Mobile', pkg: '1800 یوسی', cover: pubg, fields: [{ label: 'ایمیل یا شماره‌ی اکانت', value: 'player@example.com', ltr: true }, { label: 'رمز', value: '••••••', ltr: false }, { label: 'نوع ورود', value: 'گوگل', ltr: false }], price: 3381500 },
  coupon: { value: 'BIXY50', state: 'applied' as const, message: '۵۰٬۰۰۰ تومان از جمع سبد کم شد (نمونه).' },
  verification: { status: 'l2' as const, text: 'لازم: سطح ۲ (نمونه)، سطح شما کافی است' },
  payment: { value: 'mixed' as const, wallet: 500000 },
  total: 1652880,
  lines: [
    { label: 'جمع ۳ ردیف', value: 1702880 },
    { label: 'کد تخفیف BIXY50', value: 50000, sign: '− ', tone: 'ok' as const },
  ],
  split: { wallet: 500000, gateway: 1152880 },
  mobile: {
    barLabel: 'مبلغ کل (۳ ردیف)',
    priceNote: 'قیمت یک ردیف ۱۲٬۳۴۰ تومان بیشتر شد',
    disclaimer: 'قیمت‌ها زنده‌اند و تا لحظه پرداخت ممکن است تغییر کنند. همه مبلغ‌ها نمونه‌اند. درگاه: منتظر تأیید فنی.',
  },
  desktop: {
    priceNote: 'قیمت ردیف دوم ۱۲٬۳۴۰ تومان بیشتر شد. مبلغ کل با قیمت جدید حساب شده است.',
    disclaimer: 'قیمت‌ها زنده‌اند و تا لحظه پرداخت ممکن است تغییر کنند. مبلغ‌ها نمونه‌اند. درگاه: منتظر تأیید فنی.',
  },
}
