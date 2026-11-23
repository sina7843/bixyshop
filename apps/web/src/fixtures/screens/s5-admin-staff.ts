// Sample data of pages/source/stage5/StaffMobile.dc.html and StaffDesktop.dc.html.
// The mobile board's «fulPerms» is the «انجام سفارش» column of `perms`.
export default {
  roleOptions: [
    { value: 'admin', label: 'مدیر' },
    { value: 'ful', label: 'انجام سفارش' },
    { value: 'support', label: 'پشتیبانی' },
    { value: 'content', label: 'محتوا' },
  ],
  // role of the admin: its permissions are locked
  lockedRole: 'admin',
  // role shown first in the mobile permission card
  mobileRole: 'ful',
  staff: [
    { initial: 'م', name: 'مریم', phone: '0912 ••• 1100', role: 'admin', state: 'فعال', tone: 'ok', today: '۱۲ اقدام' },
    { initial: 'س', name: 'سارا', phone: '0935 ••• 2201', role: 'ful', state: 'فعال', tone: 'ok', today: '۱۸ ردیف انجام' },
    { initial: 'ر', name: 'رضا', phone: '0901 ••• 3302', role: 'ful', state: 'فعال', tone: 'ok', today: '۱۴ ردیف انجام' },
    { initial: 'ن', name: 'نیلوفر', phone: '0919 ••• 4403', role: 'support', state: 'فعال', tone: 'ok', today: '۹ تیکت' },
    { initial: 'ک', name: 'کیان', phone: '0938 ••• 5504', role: 'content', state: 'دعوت‌شده', tone: 'neutral', today: '—' },
  ],
  // one row per permission; `on` follows the order of roleOptions
  perms: [
    { label: 'دیدن سفارش‌ها', on: [true, true, true, false] },
    { label: 'برداشتن ردیف از صف و ثبت انجام', on: [true, true, false, false] },
    { label: 'برگشت وجه', on: [true, false, false, false] },
    { label: 'تغییر قیمت، نرخ و سود', on: [true, false, false, false] },
    { label: 'بررسی احراز', on: [true, false, true, false] },
    { label: 'پاسخ تیکت', on: [true, true, true, false] },
    { label: 'بنرها، بلاگ و متن‌ها', on: [true, false, false, true] },
    { label: 'سقف‌ها و سطح احراز', on: [true, false, false, false] },
    { label: 'همکاران و دسترسی', on: [true, false, false, false] },
  ],
}
