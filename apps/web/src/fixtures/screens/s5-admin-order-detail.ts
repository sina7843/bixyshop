// Sample data of pages/source/stage5/OrderMobile.dc.html and OrderDesktop.dc.html (same data on both boards).
import type { DeliveryRowItem } from '@/pages/admin/OrderDetailPage.vue'
import type { KeyValueItem } from '@/ds/KeyValueList.vue'
import type { ProgressStep } from '@/ds/ProgressSteps.vue'

export default {
  number: '#1042',
  payment: 'confirmed' as const,
  fulfillment: 'partial' as const,
  placedAt: '۲۸ مهر، ۱۸:۴۰',
  customer: [
    { label: 'موبایل', value: '0912 345 6789', ltr: true, copy: true },
    { label: 'سطح احراز', value: 'سطح ۱' },
    { label: 'مجموع خرید حساب', value: '۱۸٬۹۴۰٬۰۰۰ تومان' },
    { label: 'سفارش‌ها', value: '۷ سفارش' },
    { label: 'کیف پول', value: '۵۰۰٬۰۰۰ تومان' },
  ] as KeyValueItem[],
  rows: [
    { index: 1, pkg: '325 یوسی', game: 'PUBG Mobile', price: 620290, account: [{ label: 'آی‌دی بازی', value: '5123456789', ltr: true }], payment: 'confirmed', fulfillment: 'done', updated: 'واریز شد، ۱۹:۰۲، سارا' },
    { index: 2, pkg: '325 یوسی', game: 'PUBG Mobile', price: 620290, account: [{ label: 'آی‌دی بازی', value: '5198700112', ltr: true }], payment: 'confirmed', fulfillment: 'progress', updated: 'برداشته شد، ۴ دقیقه پیش، سارا' },
    { index: 3, pkg: '520 الماس', game: 'Free Fire', price: 412300, account: [{ label: 'آی‌دی بازی', value: '884120931', ltr: true }], payment: 'confirmed', fulfillment: 'queue', updated: 'در صف، بدون مسئول' },
  ] as DeliveryRowItem[],
  // V-04 staging state `?state=login` (display review only): a login-delivery row taken by the signed-in staff.
  loginRow: { index: 4, pkg: '1800 یوسی', game: 'PUBG Mobile', price: 3381500, account: [{ label: 'ایمیل یا شماره‌ی اکانت', value: 'player@example.com', ltr: true }, { label: 'رمز', value: '••••••', ltr: false }, { label: 'نوع ورود', value: 'گوگل', ltr: false }], payment: 'confirmed', fulfillment: 'progress', updated: 'برداشته شد، همین الان، شما', mine: true, secret: true } as DeliveryRowItem,
  // D6: the coupon shows like the customer side (s2-cart). 1,290,580 + 412,300 − 50,000 = 1,652,880; the 325 rows'
  // paid prices (620,290 each = 1,290,580 − 50,000) already carry the coupon.
  lines: [
    { label: '325 یوسی × ۲ اکانت', value: 1290580 },
    { label: '520 الماس Free Fire', value: 412300 },
    { label: 'کد تخفیف BIXY50', value: 50000, sign: '− ', tone: 'ok' as const },
  ],
  total: 1652880,
  // D14: colleagues who can take a row (choices of «تغییر مسئول»; the API lists staff with «انجام سفارش»).
  colleagues: ['رضا', 'مریم'],
  split: { wallet: 500000, gateway: 1152880 },
  note: { text: 'مشتری برای ردیف ۲ تیکت زده. بعد از انجام، در تیکت خبر بدهید.', by: 'سارا، ۱۹:۰۵' },
  history: [
    { title: 'ثبت و پرداخت', note: '۱۸:۴۰، کیف پول و درگاه', state: 'done' },
    { title: 'ردیف ۱ انجام شد', note: '۱۹:۰۲، سارا', state: 'done' },
    { title: 'تیکت مشتری درباره ردیف ۲', note: '۱۸:۵۵', state: 'done' },
    { title: 'ردیف ۲ در حال انجام', note: 'سارا، ۴ دقیقه پیش', state: 'current' },
    { title: 'ردیف ۳ در صف', state: 'todo' },
  ] as ProgressStep[],
}
