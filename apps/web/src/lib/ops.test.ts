import { describe, expect, it } from 'vitest'
import { STAFF_ROLES } from '@bixyshop/shared'
import { marginPct, permissionMatrix, tomanText } from './ops'

describe('ops formatting', () => {
  it('IRR → toman exactly: whole toman, a kept rial digit, negatives, null', () => {
    expect(tomanText('25000')).toBe('۲٬۵۰۰')
    expect(tomanText('12345')).toBe('۱٬۲۳۴٫۵')
    expect(tomanText('-5000')).toBe('−۵۰۰')
    expect(tomanText(null)).toBe('—')
    expect(marginPct(2000)).toBe('۲۰٫۰٪')
  })
  it('the read-only permission matrix follows ROLE_PERMISSIONS', () => {
    const m = permissionMatrix()
    const settings = m.find((p) => p.key === 'settings')!
    expect(settings.on.filter(Boolean)).toHaveLength(1)
    expect(settings.on[STAFF_ROLES.indexOf('super_admin')]).toBe(true)
    expect(m.find((p) => p.key === 'view')!.on.every(Boolean)).toBe(true)
  })
})
