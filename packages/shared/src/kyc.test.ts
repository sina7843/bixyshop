import { describe, expect, it } from 'vitest'
import { DEFAULT_LEVELS, DEFAULT_LIMITS } from './kyc'
import { limitsSchema, nationalCodeSchema, policyBody, ruleSpecSchema } from './kyc-schemas'

describe('kyc schemas', () => {
  it('national code: Persian/Latin digits, spaces and dashes normalised; checksum enforced', () => {
    expect(nationalCodeSchema.parse('۰۰۱۲۳۴۵۶۷۹')).toBe('0012345679')
    expect(nationalCodeSchema.safeParse('001-234567-9').success).toBe(true)
    expect(nationalCodeSchema.safeParse('0012345678').success).toBe(false)
    expect(nationalCodeSchema.safeParse('1111111111').success).toBe(false)
    expect(nationalCodeSchema.safeParse('12345').error?.issues[0]?.message).toBe('INVALID_NATIONAL_CODE')
  })

  it('rules: no code evaluation, two nesting levels at most, AND/OR only, reserved keys refused', () => {
    const base = { key: 'r1', name: 'n', operator: 'AND', requiredLevel: 2, message: 'm' }
    const leaf = { type: 'cart_total', op: 'gte', amountIrr: '1000' }
    const g = (c: object) => ({ type: 'group', operator: 'OR', conditions: [c] })
    expect(ruleSpecSchema.safeParse({ ...base, conditions: [g(g(leaf))] }).success).toBe(true)
    expect(ruleSpecSchema.safeParse({ ...base, conditions: [g(g(g(leaf)))] }).success).toBe(false)
    expect(ruleSpecSchema.safeParse({ ...base, conditions: [{ type: 'script', code: '1' }] }).success).toBe(false)
    expect(ruleSpecSchema.safeParse({ ...base, operator: 'XOR', conditions: [leaf] }).success).toBe(false)
    expect(ruleSpecSchema.safeParse({ ...base, conditions: [{ ...leaf, amountIrr: '0' }] }).success).toBe(false)
    expect(ruleSpecSchema.safeParse({ ...base, key: 'limits.cart.l1', conditions: [leaf] }).success).toBe(false)
  })

  it('limits: whole toman caps, a higher level never lower; policy keys unique', () => {
    const caps = (a: string | null, b: string | null, c: string | null) => ({ ...DEFAULT_LIMITS, cartCap: { on: true, caps: { '1': a, '2': b, '3': c } } })
    expect(limitsSchema.safeParse(caps('10000', '50000', null)).success).toBe(true)
    expect(limitsSchema.safeParse(caps('50000', '10000', null)).success).toBe(false)
    expect(limitsSchema.safeParse(caps(null, '10000', null)).success).toBe(false)
    expect(limitsSchema.safeParse(caps('10005', null, null)).success).toBe(false)
    const rule = { key: 'a', name: 'n', operator: 'AND', requiredLevel: 2, message: 'm', conditions: [{ type: 'always' }] }
    expect(policyBody.safeParse({ baseVersion: 0, note: 'n', levels: DEFAULT_LEVELS, limits: DEFAULT_LIMITS, outage: 'manual', rules: [rule, rule] }).success).toBe(false)
  })
})
