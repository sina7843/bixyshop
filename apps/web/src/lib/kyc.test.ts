import { describe, expect, it } from 'vitest'
import { levelChip } from '@bixyshop/shared'
import { irrToToman, resultSourceFa, tomanToIrr } from './kyc'

describe('kyc helpers', () => {
  it('toman input → IRR: Persian digits and separators, empty = no cap, junk refused', () => {
    expect(tomanToIrr('۵٬۰۰۰٬۰۰۰')).toBe('50000000')
    expect(tomanToIrr(' 1,000 ')).toBe('10000')
    expect(tomanToIrr('')).toBeNull()
    expect(tomanToIrr('۱۲.۵')).toBeUndefined()
    expect(tomanToIrr('-5')).toBeUndefined()
  })
  it('IRR → toman never rounds: a non-whole toman gives null', () => {
    expect(irrToToman('50000000')).toBe('5000000')
    expect(irrToToman('15')).toBeNull()
    expect(irrToToman(null)).toBeNull()
  })
  it('D11 result source and the design chip numbering (PRD L2 = «سطح ۱»)', () => {
    expect(resultSourceFa({ source: 'provider_error', status: 'manual_review' })).toBe('خطای سرویس احراز')
    expect(resultSourceFa({ source: 'manual', status: 'approved', decidedByName: 'سارا' })).toBe('دستی، سارا')
    expect(resultSourceFa({ source: 'provider', status: 'approved' })).toBe('سیستمی')
    expect(levelChip(1)).toBe('unverified')
    expect(levelChip(2)).toBe('l1')
    expect(levelChip(3)).toBe('l2')
    expect(levelChip(2, { status: 'manual_review' })).toBe('pending')
    expect(levelChip(1, { status: 'changes_requested' })).toBe('fix')
  })
})
