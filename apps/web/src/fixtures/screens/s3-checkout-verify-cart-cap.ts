// Design fixture: pages/source/stage3/VerifyMobile.dc.html + VerifyDesktop.dc.html (mode "single").
import type { LevelStep } from '@/ds/LevelCard.vue'
import type { OrderSummaryLine } from '@/ds/OrderSummary.vue'
import type { ProgressStep } from '@/ds/ProgressSteps.vue'

export interface VerifyField {
  key: string
  label: string
  placeholder?: string
  help?: string
  dir?: 'ltr' | 'rtl'
  required?: boolean
}

export interface AccountTotal {
  cap: number
  capNote: string
  previousLabel: string
  previous: number
  previousPercent: number
  cart: number
  cartPercent: number
  sum: number
}

export default {
  cartCount: 3,
  user: 'سارا',
  flow: [
    { title: 'سبد', state: 'done' },
    { title: 'ورود', state: 'done' },
    { title: 'احراز (این خرید)', state: 'current' },
    { title: 'پرداخت', state: 'todo' },
  ] as ProgressStep[],
  level: {
    current: 'احرازنشده',
    required: 'سطح ۱',
    reason: 'جمع این سبد ۱٬۶۵۲٬۸۸۰ تومان است و از سقف یک خرید بدون احراز (۱٬۰۰۰٬۰۰۰ تومان، نمونه) بیشتر است.',
    steps: [
      { title: 'اطلاعات هویتی', state: 'current', note: 'فیلدها را مدیر برای هر سطح تعیین می‌کند' },
      { title: 'بررسی', state: 'todo', note: 'بررسی خودکار یا به‌دست همکار' },
      { title: 'نتیجه و ادامه پرداخت', state: 'todo' },
    ] as LevelStep[],
  },
  // V-02 staging state `?reason=all-purchases`: the «احراز برای همه‌ی خریدها» rule caused this step.
  allPurchasesReason: 'برای خرید از بیکسی‌شاپ احراز سطح ۱ لازم است.',
  accountTotal: null as AccountTotal | null,
  fieldsNote: 'فیلدها نمونه‌اند: منتظر تأیید فنی',
  fields: [
    { key: 'fullName', label: 'نام و نام خانوادگی', placeholder: 'مثلاً: سارا محمدی', required: true },
    { key: 'nationalId', label: 'کد ملی', placeholder: '۱۰ رقم', dir: 'ltr', required: true, help: 'فقط ارقام، بدون خط تیره.' },
  ] as VerifyField[],
  upload: { label: 'تصویر کارت ملی', hint: 'JPG یا PNG، تا ۵ مگابایت (نمونه)', accept: 'image/jpeg,image/png' },
  fallbackNote: 'اگر سرویس احراز در دسترس نباشد، مدارک را همکار بررسی می‌کند.',
  summary: {
    lines: [
      { label: 'جمع ۳ ردیف', value: 1702880 },
      { label: 'کد تخفیف BIXY50', value: 50000, sign: '− ', tone: 'ok' },
    ] as OrderSummaryLine[],
    total: 1652880,
  },
}
