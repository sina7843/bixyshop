// Sample data of pages/source/stage4/PanelVerifyMobile.dc.html and PanelVerifyDesktop.dc.html.
// Caps, level names, level documents and the review note are admin settings: sample values only.
import type { LevelStep } from '@/ds/LevelCard.vue'
import type { Tone } from '@/ds/StatusChip.vue'
import type { VerificationStatus } from '@/ds/VerificationChip.vue'

interface Level {
  title: string
  state: string
  tone: Tone
  icon: string
  needs: string
  limits: string
}

const levels: Level[] = [
  { title: 'سطح ۱', state: 'تأییدشده', tone: 'ok', icon: 'check-circle', needs: 'نام، کد ملی و تصویر کارت ملی', limits: 'سقف یک خرید ۵ میلیون، مجموع ۵۰ میلیون تومان (نمونه)' },
  { title: 'سطح ۲', state: 'در دسترس', tone: 'neutral', icon: 'lock', needs: 'عکس چهره همراه کارت ملی', limits: 'سقف‌های بالاتر، به تعیین مدیریت (نمونه)' },
]

const levelSteps: LevelStep[] = [
  { title: 'عکس چهره', state: 'current', note: 'فیلدها را مدیر برای هر سطح تعیین می‌کند' },
  { title: 'بررسی', state: 'todo', note: 'بررسی خودکار یا به‌دست همکار' },
  { title: 'فعال شدن سقف‌های جدید', state: 'todo' },
]

export default {
  user: 'حساب من',
  cartCount: 0,
  verification: 'l1' as VerificationStatus,
  cartCap: 5000000,
  cartCapNote: 'سبدهای بزرگ‌تر پیش از پرداخت، احراز سطح ۲ می‌خواهند.',
  accountCap: 50000000,
  accountUsed: 18940000,
  accountLeft: 31060000,
  accountUsedPercent: 38,
  levels,
  current: 'سطح ۱',
  required: 'سطح ۲',
  reason: 'برای سبدهای بالاتر از ۵٬۰۰۰٬۰۰۰ تومان یا وقتی مجموع خرید به سقف حساب برسد (نمونه).',
  levelSteps,
  upgrade: {
    title: 'ارتقا به سطح ۲',
    chip: 'فیلدها نمونه‌اند: منتظر تأیید فنی',
    nameLabel: 'نام و نام خانوادگی',
    name: 'سارا محمدی',
    nameLocked: 'در سطح ۱ تأیید شده',
    photoLabel: 'عکس چهره همراه کارت ملی',
    photoHint: 'JPG یا PNG، تا ۵ مگابایت (نمونه)',
    note: 'بررسی معمولاً در ساعات کاری انجام می‌شود (نمونه). نتیجه را با پیامک خبر می‌دهیم.',
  },
  mobile: {
    intro: 'ورود شما فقط با کد یک‌بارمصرف است. احراز فقط وقتی لازم می‌شود که خریدی از سقف‌های تعیین‌شده بگذرد.',
    capsHint: 'ارقام نمونه‌اند',
  },
  desktop: {
    intro: 'ورود فقط با کد یک‌بارمصرف است. احراز فقط وقتی لازم می‌شود که خریدی از سقف‌های تعیین‌شده بگذرد.',
    capsHint: 'ارقام نمونه‌اند و مدیریت تعیین می‌کند',
  },
}
