// Sample data of pages/source/stage5/StaffMobile.dc.html and StaffDesktop.dc.html.
// The mobile board's «fulPerms» is the «انجام سفارش» column of `perms`.
import type { Permission } from '@bixyshop/shared'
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
  // D9: one row per permission of business rules §9 (PERMISSIONS in packages/shared rbac.ts, the keys router
  // meta.permission uses); `on` follows the order of roleOptions. The roles follow ROLE_PERMISSIONS: مدیر = super_admin,
  // انجام سفارش = fulfillment_operator, پشتیبانی = support_agent (never verification, rates or finance), محتوا = catalog_manager.
  perms: [
    { key: 'view', label: 'مشاهده', on: [true, true, true, true] },
    { key: 'edit', label: 'ویرایش', on: [true, false, false, true] },
    { key: 'fulfil', label: 'انجام سفارش', on: [true, true, false, false] },
    { key: 'assign', label: 'تغییر مسئول', on: [true, false, false, false] },
    { key: 'finance', label: 'مالی', on: [true, false, false, false] },
    { key: 'rates', label: 'نرخ‌ها', on: [true, false, false, false] },
    { key: 'verification', label: 'احراز', on: [true, false, false, false] },
    { key: 'content', label: 'محتوا', on: [true, false, false, true] },
    { key: 'settings', label: 'تنظیمات', on: [true, false, false, false] },
  ] as { key: Permission; label: string; on: boolean[] }[],
}
