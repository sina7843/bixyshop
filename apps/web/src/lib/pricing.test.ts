import { describe, expect, it } from 'vitest'
import { bpText, irrToTomanInput, irrToTomanText, percentToBp } from './pricing'

describe('pricing display helpers (the browser only moves the decimal point)', () => {
  it('IRR decimals → toman text without rounding', () => {
    expect(irrToTomanText('4491000.50')).toBe('۴۴۹٬۱۰۰٫۰۵')
    expect(irrToTomanText('900000.0000')).toBe('۹۰٬۰۰۰')
    expect(irrToTomanText('15')).toBe('۱٫۵')
    expect(irrToTomanText('5')).toBe('۰٫۵')
    expect(irrToTomanText('0.5')).toBe('۰٫۰۵')
    expect(irrToTomanText('-150.00')).toBe('−۱۵')
    expect(irrToTomanText(null)).toBe('—')
    expect(irrToTomanText('abc')).toBe('—')
  })
  it('percent ↔ basis points and toman inputs', () => {
    expect(percentToBp('۱۲.۵')).toBe(1250)
    expect(percentToBp('-10')).toBe(-1000)
    expect(percentToBp('')).toBe(0)
    expect(percentToBp('1.234')).toBeNull()
    expect(bpText(835)).toBe('۸٫۳۵٪')
    expect(bpText(-1000)).toBe('−۱۰٪')
    expect(irrToTomanInput('50000')).toBe('5000')
    expect(irrToTomanInput('5')).toBe('')
  })
})
