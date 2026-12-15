// Who is signed in: the real session from GET /api/auth/me. With `?fixture=design` (the design QA
// contract, dev and staging only) the sample people of the design boards are signed in instead.
// Without a session the panels fail closed; permissions here only shape the UI, the server enforces them.
import { computed, shallowRef } from 'vue'
import { canOnCustomer, toLocalMobile, type CustomerAction, type MeResponse, type Role, type SessionUser } from '@bixyshop/shared'
import { api, setCsrfToken } from '@/lib/api'
import { fixtureRole } from '@/fixtures'
import { sampleAdmin, sampleAdminBadges, sampleCustomer, sampleLimitedStaff } from '@/fixtures/shell'

/** Admin permissions of business rules §9 (main admin opens or closes each one per colleague). */
export type AdminPermission = 'view' | 'edit' | 'fulfil' | 'assign' | 'finance' | 'rates' | 'verification' | 'content' | 'settings'

export interface CustomerSession {
  /** Account mobile number: read-only for everyone, shown in Latin digits. */
  phone: string
  verification: 'none' | 'unverified' | 'l1' | 'l2' | 'pending' | 'fix'
}

export interface StaffSession {
  name: string
  role: string
  roleShort: string
  panelTitle: string
  permissions: AdminPermission[]
  /** Real sessions only (Latin digits); the design boards draw no phone. */
  phone?: string
}

// __DESIGN_TOOLS__ first, so a production build folds this to false and drops the sample data.
// ST-04: the review modes `?fixture=empty|error` sign the sample people in too, so the designer needs no login.
export const designSession: boolean =
  __DESIGN_TOOLS__ && ['design', 'empty', 'error'].includes(new URLSearchParams(location.search).get('fixture') ?? '')

/** The signed-in user as the API reports it (null: signed out, or not loaded yet). */
export const me = shallowRef<SessionUser | null>(null)

/** 09123456789 / +989123456789 → «0912 345 6789», the boards' spelling. */
export const displayPhone = (phone: string) => toLocalMobile(phone).replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3')

// Highest role first: it names the panel's role line.
const roleLabels: [Role, string][] = [
  ['super_admin', 'مدیر فروشگاه'],
  ['finance_admin', 'مالی'],
  ['risk_reviewer', 'بررسی احراز'],
  ['pricing_manager', 'نرخ و سود'],
  ['catalog_manager', 'بازی‌ها و محتوا'],
  ['fulfillment_operator', 'انجام سفارش'],
  ['support_agent', 'پشتیبانی'],
]
const adminPermissions = new Set<string>(['view', 'edit', 'fulfil', 'assign', 'finance', 'rates', 'verification', 'content', 'settings'])

export const customer = computed<CustomerSession | null>(() => {
  if (designSession) return sampleCustomer
  // ponytail: KYC arrives in a later stage, so every real account is «احرازنشده» until then.
  return me.value ? { phone: displayPhone(me.value.phone), verification: 'unverified' } : null
})

export const staff = computed<StaffSession | null>(() => {
  if (designSession) return fixtureRole === 'limited-staff' ? sampleLimitedStaff : sampleAdmin
  const u = me.value
  if (!u?.isStaff || !u.mfaVerified) return null
  const short = roleLabels.find(([r]) => u.roles.includes(r))?.[1] ?? 'همکار'
  const isManager = u.roles.includes('super_admin')
  return {
    name: u.displayName || displayPhone(u.phone),
    role: isManager ? short : `همکار ${short}`,
    roleShort: short,
    panelTitle: u.permissions.includes('settings') ? 'پنل مدیریت' : 'پنل همکاران',
    phone: displayPhone(u.phone),
    permissions: u.permissions.filter((p): p is AdminPermission => adminPermissions.has(p)),
  }
})

// ponytail: no counters exist before the order stages; real badges come with their APIs.
export const adminBadges = designSession ? sampleAdminBadges : { queue: 0, verification: 0, tickets: 0, notifications: 0 }

export const can = (permission?: AdminPermission): boolean => !!staff.value && (!permission || staff.value.permissions.includes(permission))

/** Customer-data gate (F-11): the same shared function the server uses. */
export const canCustomer = (action: CustomerAction): boolean => !!staff.value && canOnCustomer(staff.value.permissions, action)

/** Where to go after login: only a same-site path (no `//host` or `/\host` open redirect). */
export function safeNext(next: unknown, fallback = '/account'): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : fallback
}

let pending: Promise<SessionUser | null> | null = null

export function setSession(user: SessionUser | null, csrfToken: string | null) {
  me.value = user
  setCsrfToken(csrfToken)
  pending = Promise.resolve(user)
}

/** Loads the session once (force: reload). A failed load counts as signed out and is retried next time. */
export function loadSession(force = false): Promise<SessionUser | null> {
  if (designSession) return Promise.resolve(null)
  if (pending && !force) return pending
  // A late answer never overwrites a newer session (e.g. a login that finished meanwhile).
  const p: Promise<SessionUser | null> = api<MeResponse>('/api/auth/me').then(
    (r) => {
      if (pending === p) setSession(r.user, r.csrfToken)
      return me.value
    },
    () => {
      if (pending === p) {
        setSession(null, null)
        pending = null
      }
      return me.value
    },
  )
  pending = p
  return p
}

export async function logout() {
  // The cookies are cleared server-side; locally we forget the session whatever the response.
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {})
  setSession(null, null)
}
