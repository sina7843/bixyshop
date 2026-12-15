import { describe, expect, it } from 'vitest'
import { checkOrderFields, divDecimal, foldSearch, parseDecimal, type OrderFieldDef } from './catalog'
import { slugify } from './catalog-schemas'

const f = (over: Partial<OrderFieldDef>): OrderFieldDef => ({ key: 'player_id', label: 'آی‌دی', type: 'number', required: true, minLength: 8, maxLength: 12, options: [], packageIds: null, ...over })

describe('catalog helpers', () => {
  it('parses money exactly (no floats) and divides with half-up rounding', () => {
    expect(parseDecimal('4.99', 2)).toBe(499n)
    expect(parseDecimal('۸۰', 2)).toBe(8000n)
    expect(parseDecimal('4.999', 2)).toBeNull()
    expect(parseDecimal('-1', 2)).toBeNull()
    expect(parseDecimal('1e3', 2)).toBeNull()
    expect(parseDecimal('12.5', 0)).toBeNull()
    expect(divDecimal(8000n, 3n, 4)).toBe('2666.6667')
    expect(divDecimal(1n, 8n, 2)).toBe('0.13')
    expect(() => divDecimal(1n, 0n, 2)).toThrow()
  })

  it('folds search text and builds Latin slugs', () => {
    expect(foldSearch('پابجي موبايل')).toBe(foldSearch('پابجی‌موبایل'))
    expect(foldSearch('PUBG  Mobile')).toBe('pubgmobile')
    expect(slugify('PUBG: New State')).toBe('pubg-new-state')
  })

  it('checks order fields: unknown, required, format, choice, scope; code needs none; secrets never accepted', () => {
    const fields = [f({}), f({ key: 'login', type: 'choice', required: false, minLength: null, maxLength: null, options: ['گوگل', 'اپل'] }), f({ key: 'pass', type: 'secret', required: false, packageIds: ['p2'] })]
    expect(checkOrderFields(fields, 'p1', 'player_topup', { player_id: '۵۱۲۳۴۵۶۷۸۹' })).toEqual({ values: { player_id: '5123456789' }, issues: [] })
    expect(checkOrderFields(fields, 'p1', 'player_topup', { player_id: '5123456789', login: 'یاهو' }).issues).toEqual([{ key: 'login', code: 'CHOICE' }])
    expect(checkOrderFields(fields, 'p1', 'player_topup', { pass: 'x' }).issues).toEqual([
      { key: 'pass', code: 'UNKNOWN' },
      { key: 'player_id', code: 'REQUIRED' },
    ])
    expect(checkOrderFields(fields, 'p2', 'manual', { player_id: '5123456789', pass: 'hunter2' }).issues).toEqual([{ key: 'pass', code: 'NOT_ACCEPTED' }])
    expect(checkOrderFields(fields, 'p1', 'code', { player_id: '5123456789' }).issues).toEqual([{ key: 'player_id', code: 'UNKNOWN' }])
    expect(checkOrderFields(fields, 'p1', 'code', {}).issues).toEqual([])
    expect(checkOrderFields([f({ type: 'text' })], 'p1', 'manual', { player_id: 'abc‮def12' }).issues).toEqual([{ key: 'player_id', code: 'FORMAT' }])
  })
})
