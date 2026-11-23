// Sample people of the design boards (design handoff, pages/source). Sample data only: real sessions
// come from the auth stage (BIXY-01). Names, numbers and badge counts here are the boards' samples.
import type { CustomerSession, StaffSession } from '@/lib/session'

export const sampleCustomer: CustomerSession = { phone: '0912 345 6789', verification: 'l1' }

/** Store manager of the admin boards: every permission. */
export const sampleAdmin: StaffSession = {
  name: 'مریم',
  role: 'مدیر فروشگاه',
  roleShort: 'مدیر فروشگاه',
  panelTitle: 'پنل مدیریت',
  permissions: ['view', 'edit', 'fulfil', 'assign', 'finance', 'rates', 'verification', 'content', 'settings'],
}

/** Colleague of the no-access board (`?as=limited-staff`): fulfils orders, nothing else. */
export const sampleLimitedStaff: StaffSession = {
  name: 'سارا',
  role: 'همکار انجام سفارش',
  roleShort: 'انجام سفارش',
  panelTitle: 'پنل همکاران',
  permissions: ['view', 'fulfil'],
}

/** Open-work counters shown as badges in the admin navigation. */
export const sampleAdminBadges = { queue: 9, verification: 3, tickets: 4, notifications: 3 }
