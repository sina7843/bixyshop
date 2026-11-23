// Who is signed in. Authentication is BIXY-01 (not built yet): until then the only sessions are the
// sample people of the design boards, and only while design fixtures are on. Without a session the
// panels fail closed (no access); permissions here only shape the UI, the server must enforce them.
import { fixtureRole, fixturesOn } from '@/fixtures'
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
}

// __DESIGN_TOOLS__ first, so a production build folds these to null and drops the sample data.
export const customer: CustomerSession | null = __DESIGN_TOOLS__ && fixturesOn ? sampleCustomer : null
export const staff: StaffSession | null = __DESIGN_TOOLS__ && fixturesOn ? (fixtureRole === 'limited-staff' ? sampleLimitedStaff : sampleAdmin) : null
export const adminBadges = __DESIGN_TOOLS__ && fixturesOn ? sampleAdminBadges : { queue: 0, verification: 0, tickets: 0, notifications: 0 }

export const can = (permission?: AdminPermission): boolean => !!staff && (!permission || staff.permissions.includes(permission))
