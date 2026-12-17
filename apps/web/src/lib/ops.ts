// BIXY-07 admin operations client: overview, margin report, alerts, modules and emergency switches, staff, launch
// gate and vendor matrix. The server computes every figure in IRR; the browser shows toman (1 toman = 10 IRR).
import { ROLE_PERMISSIONS, STAFF_ROLES, type Permission, type StaffRole } from '@bixyshop/shared'
import { api } from './api'
import { faDigits, formatToman } from './format'

export type Range = 'today' | 'week' | 'month'
export interface OpsAlert { id: string; kind: string; severity: 'info' | 'warn' | 'critical'; text: string; subjectType: string | null; subjectId: string | null; createdAt: string }
export interface Switches { referral: boolean; loyalty: boolean; salePaused: boolean; checkoutPaused: boolean; updatedAt: string | null }
export interface Dashboard {
  range: { from: string; to: string }
  switches: Switches
  sales?: { orders: number; grossIrr: string; refundsIrr: string; netIrr: string; expectedMarginIrr: string; costUnknownUnits: number; days: { day: string; gross: string }[] }
  queue?: { open: number; unassigned: number; overdue: number; followup: number }
  kyc?: { waiting: number; oldestAt: string | null; ordersInReview: number }
  tickets?: { unanswered: number; oldestAt: string | null }
  refunds?: { requested: number }
  incidents?: { paymentsUnknown: number }
  lowStock?: { id: string; label: string; game: string; available: number; threshold: number }[]
  providersDown?: { provider: string; kind: string; status: string }[]
  alerts: OpsAlert[]
}
export interface MarginRow { key: string; name: string; orders: number; units: number; revenueIrr: string; refundsIrr: string; netIrr: string; unitCostIrr: string | null; expectedMarginIrr: string | null; marginBp: number | null; costUnknownUnits: number }
export type MarginGroup = 'game' | 'package' | 'batch'

export const dashboardGet = (range: Range) => api<Dashboard>(`/api/admin/dashboard?range=${range}`)
export const alertAck = (id: string) => api<unknown>(`/api/admin/ops/alerts/${id}/ack`, { method: 'POST' })
export const marginUrl = (o: { group: MarginGroup; range: Range; q?: string; page?: number; csv?: boolean }) =>
  `/api/admin/reports/margin?group=${o.group}&range=${o.range}&page=${o.page ?? 1}${o.q ? `&q=${encodeURIComponent(o.q)}` : ''}${o.csv ? '&format=csv' : ''}`
export const marginGet = (o: Parameters<typeof marginUrl>[0]) => api<{ rows: MarginRow[]; hasMore: boolean; page: number }>(marginUrl(o))

export const modulesGet = () => api<{ switches: Switches }>('/api/admin/settings/modules')
export const modulesPut = (body: Partial<Switches> & { reason: string }) => api<{ switches: Switches }>('/api/admin/settings/modules', { method: 'PUT', body })

export interface StaffRow { id: string; phone: string; name: string | null; status: 'active' | 'invited' | 'blocked'; roles: string[]; today: number }
export const staffList = () => api<{ staff: StaffRow[] }>('/api/admin/staff')
export const staffInvite = (body: { phone: string; name: string; role: StaffRole }) => api<{ staff: { id: string }; enrollmentCode: string | null }>('/api/admin/staff/invitations', { method: 'POST', body })
export const staffSetRole = (id: string, role: StaffRole) => api<unknown>(`/api/admin/staff/${id}`, { method: 'PATCH', body: { role } })
export const staffDeactivate = (id: string) => api<unknown>(`/api/admin/staff/${id}/deactivate`, { method: 'POST' })
export const staffResetMfa = (id: string) => api<{ enrollmentCode: string | null }>(`/api/admin/staff/${id}/reset-mfa`, { method: 'POST' })

export interface GateItem { id: string; status: 'PASS' | 'FAIL' | 'BLOCKED'; detail: string }
export interface Vendor { id: string; kind: string; name: string; status: string; contractRef: string | null; evidenceRef: string | null; iranE2eTestedAt: string | null; proposedBy: string; approvedBy: string | null }
export const launchGateGet = () => api<{ gate: { open: boolean; items: GateItem[] }; vendors: Vendor[] }>('/api/admin/launch-gate')
export const vendorCreate = (body: { kind: string; name: string; status?: string }) => api<{ vendor: Vendor }>('/api/admin/vendors', { method: 'POST', body })
export const vendorPatch = (id: string, body: Partial<Pick<Vendor, 'status' | 'contractRef' | 'evidenceRef' | 'iranE2eTestedAt'>>) => api<{ vendor: Vendor }>(`/api/admin/vendors/${id}`, { method: 'PATCH', body })
export const vendorApprove = (id: string) => api<{ vendor: Vendor }>(`/api/admin/vendors/${id}/approve`, { method: 'POST' })

// ---- labels ------------------------------------------------------------------------------------------------

/** PRD §2 roles in the staff screen's words (fixed roles, D-07-1). */
export const ROLE_FA: Record<StaffRole, string> = {
  super_admin: 'مدیر',
  fulfillment_operator: 'انجام سفارش',
  support_agent: 'پشتیبانی',
  catalog_manager: 'محتوا و کاتالوگ',
  pricing_manager: 'نرخ و قیمت',
  risk_reviewer: 'بررسی احراز',
  finance_admin: 'مالی',
}
export const PERMISSION_FA: Record<Permission, string> = {
  view: 'مشاهده',
  edit: 'ویرایش',
  fulfil: 'انجام سفارش',
  assign: 'تغییر مسئول',
  finance: 'مالی',
  rates: 'نرخ‌ها',
  verification: 'احراز',
  content: 'محتوا',
  settings: 'تنظیمات',
}
export const roleOptions = STAFF_ROLES.map((r) => ({ value: r, label: ROLE_FA[r] }))
/** The read-only permission matrix (`on` follows roleOptions), straight from the shared ROLE_PERMISSIONS. */
export const permissionMatrix = () =>
  (Object.keys(PERMISSION_FA) as Permission[]).map((key) => ({ key, label: PERMISSION_FA[key], on: STAFF_ROLES.map((r) => ROLE_PERMISSIONS[r].includes(key)) }))

/** IRR → toman text, exact: a margin that is not a whole toman keeps its rial digit («۱۲٬۳۴۵٫۶»), nothing is rounded. */
export function tomanText(irr: string | null | undefined): string {
  if (irr == null) return '—'
  const v = BigInt(irr)
  const abs = v < 0n ? -v : v
  const rest = abs % 10n
  const whole = formatToman(abs / 10n)
  return `${v < 0n ? '−' : ''}${whole}${rest ? `٫${faDigits(String(rest))}` : ''}`
}
export const marginPct = (bp: number | null) => (bp == null ? '—' : `${faDigits((bp / 100).toFixed(1).replace('.', '٫'))}٪`)
