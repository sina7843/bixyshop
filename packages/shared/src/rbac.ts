export const ROLES = [
  'customer',
  'support_agent',
  'fulfillment_operator',
  'catalog_manager',
  'pricing_manager',
  'risk_reviewer',
  'finance_admin',
  'super_admin',
] as const
export type Role = (typeof ROLES)[number]
export type StaffRole = Exclude<Role, 'customer'>

export const STAFF_ROLES = ROLES.filter((r): r is StaffRole => r !== 'customer')

export const PERMISSIONS = [
  'view',
  'edit',
  'fulfil',
  'assign',
  'finance',
  'rates',
  'verification',
  'content',
  'settings',
  'customers',
] as const
export type Permission = (typeof PERMISSIONS)[number]

/** Static role → permission map (PRD §2). Support agents never get verification, rates or finance. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  customer: [],
  support_agent: ['view'],
  fulfillment_operator: ['view', 'fulfil'],
  catalog_manager: ['view', 'edit', 'content'],
  pricing_manager: ['view', 'rates'],
  risk_reviewer: ['view', 'verification', 'customers'],
  finance_admin: ['view', 'finance', 'customers'],
  super_admin: PERMISSIONS,
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value)
}

export function isStaffRole(role: string): role is StaffRole {
  return isRole(role) && role !== 'customer'
}

export function hasStaffRole(roles: readonly string[]): boolean {
  return roles.some(isStaffRole)
}

/** Union of permissions for the given roles, in PERMISSIONS order. Unknown roles grant nothing. */
export function permissionsFor(roles: readonly string[]): Permission[] {
  const granted = new Set<Permission>()
  for (const r of roles) if (isRole(r)) for (const p of ROLE_PERMISSIONS[r]) granted.add(p)
  return PERMISSIONS.filter((p) => granted.has(p))
}
