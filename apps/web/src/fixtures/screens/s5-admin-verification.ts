// s5-admin-verification: sample data of pages/source/stage5/VerifyMobile.dc.html + VerifyDesktop.dc.html.
const queue = [
  { id: 'v1', name: 'محمد کریمی', phone: '0917 882 3305', wait: '۴۰ دقیقه', level: 'سطح ۲', reason: 'سقف یک خرید و مجموع' },
  { id: 'v2', name: 'بدون نام', phone: '0935 120 4410', wait: '۱۸ دقیقه', level: 'سطح ۱', reason: 'سقف مجموع حساب' },
  { id: 'v3', name: 'رضا نوری', phone: '0912 004 7731', wait: '۶ دقیقه', level: 'سطح ۱', reason: 'سقف یک خرید' },
]

export default {
  subtitle: 'درخواست‌هایی که خریدشان از سقف گذشته و منتظر تصمیم شما هستند.',
  tabsTop: [{ label: 'منتظر بررسی', count: 3 }, { label: 'منتظر اصلاح مشتری', count: 2 }, { label: 'بررسی‌شده' }],
  selected: 'v1',
  queue,
  status: 'pending' as const,
  fieldsKv: [
    { label: 'نام و نام خانوادگی', value: 'محمد کریمی' },
    { label: 'کد ملی', value: '0012345678', ltr: true },
    { label: 'سطح فعلی', value: 'سطح ۱، تأیید ۳ ماه پیش' },
    { label: 'مجموع خرید حساب', value: '۹٬۷۰۰٬۰۰۰ تومان' },
    // D11: where the result came from: «سیستمی» / «دستی، {نام همکار}» / «خطای سرویس احراز».
    { label: 'نتیجه بررسی', value: 'خطای سرویس احراز' },
  ],
  reasons: [
    { value: 'blur', label: 'تصویر واضح نیست' },
    { value: 'mismatch', label: 'نام با کارت یکی نیست' },
    { value: 'partial', label: 'کارت کامل دیده نمی‌شود' },
    { value: 'other', label: 'دلیل دیگر' },
  ],
  messagePlaceholder: 'مثلاً: کارت در عکس کامل دیده نمی‌شود',
  approveLabel: 'تأیید سطح ۲ و ادامه پرداخت',
  mobile: {
    title: 'محمد کریمی',
    meta: 'درخواست سطح ۲، ۴۰ دقیقه پیش، ۱ از ۳',
    notice: 'سبد ‎#1047‎ (۷٬۲۰۰٬۰۰۰ تومان) از سقف یک خرید سطح ۱ گذشته و مجموع حساب هم به سقف می‌رسد. پرداخت تا تصمیم شما متوقف است.',
    docs: ['کارت ملی', 'عکس چهره با کارت'],
    next: queue.slice(1),
  },
  desktop: {
    title: 'محمد کریمی، درخواست سطح ۲',
    meta: 'ارسال: ۴۰ دقیقه پیش، اولین درخواست این مشتری',
    notice:
      'سبد سفارش ‎#1047‎ (۷٬۲۰۰٬۰۰۰ تومان) از سقف یک خرید سطح ۱ گذشته است. مجموع خرید حساب هم با این سبد به سقف می‌رسد. پرداخت تا تصمیم شما متوقف است.',
    docs: ['کارت ملی (سطح ۱)', 'عکس چهره با کارت'],
  },
}
