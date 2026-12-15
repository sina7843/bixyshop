// Sample data of pages/source/stage4/PanelAccountMobile.dc.html and PanelAccountDesktop.dc.html.
// Name, phone, saved game IDs and the notification notes are sample values only.
import type { SegmentedOption } from '@/ds/SegmentedControl.vue'

const themes: SegmentedOption[] = [
  { value: 'light', label: 'روشن' },
  { value: 'dark', label: 'تیره' },
  { value: 'system', label: 'مثل دستگاه' },
]

export default {
  user: 'حساب من',
  cartCount: 0,
  name: 'سارا محمدی',
  nameLocked: 'با احراز سطح ۱ تأیید شده و فقط با پشتیبانی تغییر می‌کند',
  phone: '0912 345 6789',
  phoneHelp: 'ورود با همین شماره و کد یک‌بارمصرف است.',
  email: '',
  emailPlaceholder: 'name@example.com',
  emailHelp: 'برای دریافت رسید خرید.',
  idsNote: 'در صفحه بازی، با یک لمس انتخاب می‌شوند و لازم نیست دوباره تایپ کنید. شناسه‌ها نمونه‌اند.',
  // F-UI-05: games of the «افزودن آی‌دی» Select (BIXY-02 serves the games that ask for a player ID).
  idGames: ['PUBG Mobile', 'Free Fire', 'Call of Duty Mobile', 'Clash Royale', 'Brawl Stars'],
  ids: [
    { icon: 'tag', game: 'PUBG Mobile', label: 'آیدی بازیکن', id: '5123456789' },
    { icon: 'tag', game: 'Free Fire', label: 'آیدی بازیکن', id: '1234567890' },
    { icon: 'tag', game: 'Call of Duty Mobile', label: 'UID', id: '6741234567890123' },
  ],
  orderSms: true,
  orderSmsNote: 'انجام، تأخیر یا برگشت وجه هر ردیف. مدیریت تنظیمش می‌کند و از اینجا تغییر نمی‌کند.',
  ticketSms: true,
  offers: false,
  offersNote: 'حداکثر هفته‌ای یک پیام (نمونه)',
  themes,
  theme: 'system',
}
