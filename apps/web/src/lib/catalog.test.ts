import { describe, expect, it, vi } from 'vitest'
import { irrToTomanString, tomanToIrr } from './admin-catalog'

vi.stubGlobal('location', { search: '' }) // fixtures read the query at import time
const { etaFa, irrToToman, unavailableLabel } = await import('./catalog')

describe('catalog money and labels (IRR on the wire, toman on screen)', () => {
  it('converts IRR ↔ toman exactly and refuses partial toman', () => {
    expect(irrToToman('4446090')).toBe(444609)
    expect(irrToToman('4446095')).toBeNull()
    expect(irrToToman(null)).toBeNull()
    expect(irrToToman('12.5')).toBeNull()
    expect(tomanToIrr('۱۲۵٬۰۰۰')).toBe('1250000')
    expect(tomanToIrr('12.5')).toBeNull()
    expect(tomanToIrr('-1')).toBeNull()
    expect(irrToTomanString('1250000')).toBe('125000')
    expect(irrToTomanString('1250005')).toBe('')
  })
  it('labels ETA and unavailable packages in Persian', () => {
    expect(etaFa(30)).toBe('حدود ۳۰ دقیقه')
    expect(etaFa(120)).toBe('حدود ۲ ساعت')
    expect(unavailableLabel(['DEMO', 'OUT_OF_STOCK'])).toBe('فقط نمایشی')
    expect(unavailableLabel(['OUT_OF_STOCK'])).toBe('ناموجود')
    expect(unavailableLabel(['CHECKOUT_CLOSED'])).toBe('فروش بسته است')
  })
})
