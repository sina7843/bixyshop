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
] as const
export type Permission = (typeof PERMISSIONS)[number]

/** Static role → permission map (PRD §2). Support agents never get verification, rates or finance. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  customer: [],
  support_agent: ['view'],
  fulfillment_operator: ['view', 'fulfil'],
  catalog_manager: ['view', 'edit', 'content'],
  pricing_manager: ['view', 'rates'],
  risk_reviewer: ['view', 'verification'],
  finance_admin: ['view', 'finance'],
  super_admin: PERMISSIONS,
}

/**
 * Customer data (F-11, business rules §9). One model for the web gate and the server: each action needs any one
 * of these permissions. Viewing needs `view`, wallet actions `finance`, level and verification actions
 * `verification`. The unmasked phone goes to those who act on the customer's money or identity (this replaces
 * the former `customers` permission, which exactly these roles held).
 */
export const CUSTOMER_RULES = {
  view: ['view'],
  wallet: ['finance'],
  level: ['verification'],
  fullPhone: ['finance', 'verification'],
} as const satisfies Record<string, readonly Permission[]>
export type CustomerAction = keyof typeof CUSTOMER_RULES

export function canOnCustomer(permissions: readonly string[], action: CustomerAction): boolean {
  return CUSTOMER_RULES[action].some((p) => permissions.includes(p))
}

/**
 * The ticket desk (PRD §2 "Support agent: view assigned tickets/chats … reply, escalate"). D9 keeps the §9
 * permissions, so the desk is a role gate on top of `view`: other staff roles (fulfilment, pricing, finance …)
 * hold `view` for their own boards but never read or answer customer tickets.
 */
export const SUPPORT_DESK_ROLES = ['support_agent', 'super_admin'] as const satisfies readonly StaffRole[]
export const isSupportDesk = (roles: readonly string[]) => SUPPORT_DESK_ROLES.some((r) => roles.includes(r))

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
