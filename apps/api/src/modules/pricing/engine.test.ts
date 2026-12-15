// Pure engine tests: PRD §6.3/6.4 examples, markup vs gross margin, edge guards and rounding properties.
import { describe, expect, it } from 'vitest'
import { RULE_PARAMS, type PricingMode } from '@bixyshop/shared'
import { evaluatePrice, qToDecimal, decimalQ, type CostBatch } from './engine'

const run = (mode: PricingMode, params: Record<string, unknown>, o: { usdCents?: bigint | null; rateIrr?: string | null; batches?: CostBatch[]; fx?: boolean; authorized?: boolean } = {}) =>
  evaluatePrice({
    mode,
    params: RULE_PARAMS[mode].parse(params),
    hasFxSeries: o.fx ?? (mode !== 'FIXED_IRR' && params.template !== 'irr_cost_markup'),
    usdCents: o.usdCents === undefined ? 1000n : o.usdCents,
    rateIrr: o.rateIrr === undefined ? '900000' : o.rateIrr,
    batches: o.batches ?? [],
    belowFloorAuthorized: o.authorized ?? false,
  })

// $80 actually paid (+ $0 fees) for 100 units of a $100 face-value lot (PRD §6.3 B).
const LOT: CostBatch[] = [{ currency: 'USD', totalMinor: 8000n, unitsReceived: 100 }]

describe('pricing engine', () => {
  it('FX_BASED: $10 × R × 1.10 (PRD §6.4) and the client example $4.99 × 90,000 toman × 1.08 + 5,000 toman', () => {
    expect(run('FX_BASED', { markupBp: 1000 }, { usdCents: 1000n, rateIrr: '900000' }).priceIrr).toBe('9900000')
    // V-01: 4.99 × 900,000 IRR = 4,491,000 → × 1.08 = 4,850,280 → + 50,000 = 4,900,280 IRR = 490,028 toman.
    const r = run('FX_BASED', { markupBp: 800, fixedFeeIrr: '50000' }, { usdCents: 499n, rateIrr: '900000' })
    expect(r).toMatchObject({ priceIrr: '4900280', error: null, usesFx: true })
    expect(r.steps.map((s) => s.key)).toEqual(['base', 'markup', 'fixedFee', 'raw', 'price'])
  })

  it('BULK_COST uses the $80 actually paid, not the $100 face value', () => {
    // unit cost = 0.80 USD × 900,000 = 720,000 IRR; 20% gross margin → 720,000 / 0.8 = 900,000 IRR.
    const r = run('BULK_COST', { targetMarginBp: 2000 }, { batches: LOT })
    expect(r).toMatchObject({ priceIrr: '900000', costIrr: '720000.00', marginBp: 2000, usesFx: true })
    // Face value would have been 1.00 USD → 1,125,000 IRR: the engine never uses it.
    expect(r.priceIrr).not.toBe('1125000')
  })

  it('markup (of cost) and gross margin (of price) give different prices for the same 20%', () => {
    const markup = run('CUSTOM_FORMULA', { template: 'irr_cost_markup', costIrr: '720000', markupBp: 2000 })
    const margin = run('BULK_COST', { targetMarginBp: 2000 }, { batches: [{ currency: 'IRR', totalMinor: 72_000_000n, unitsReceived: 100 }], fx: false })
    expect(markup).toMatchObject({ priceIrr: '864000', marginBp: 1666 })
    expect(margin).toMatchObject({ priceIrr: '900000', marginBp: 2000, usesFx: false })
  })

  it('weighted average over batches; IRR cost is never multiplied by the USD rate', () => {
    const mixed: CostBatch[] = [
      { currency: 'USD', totalMinor: 8000n, unitsReceived: 100 }, // 72,000,000 IRR at 900,000
      { currency: 'IRR', totalMinor: 18_000_000n, unitsReceived: 100 }, // 18,000,000 IRR
    ]
    // (72,000,000 + 18,000,000) / 200 = 450,000 IRR per unit.
    expect(run('BULK_COST', { targetMarginBp: 0 }, { batches: mixed }).priceIrr).toBe('450000')
    const irrOnly: CostBatch[] = [{ currency: 'IRR', totalMinor: 18_000_000n, unitsReceived: 100 }]
    expect(run('BULK_COST', { targetMarginBp: 0 }, { batches: irrOnly, rateIrr: '900000' }).priceIrr).toBe(run('BULK_COST', { targetMarginBp: 0 }, { batches: irrOnly, rateIrr: '1800000' }).priceIrr)
    expect(run('BULK_COST', { targetMarginBp: 0 }, { batches: irrOnly }).usesFx).toBe(false)
  })

  it('FIXED_IRR ignores the rate entirely', () => {
    const a = run('FIXED_IRR', { priceIrr: '4446090' }, { rateIrr: '900000' })
    const b = run('FIXED_IRR', { priceIrr: '4446090' }, { rateIrr: '1' })
    expect(a).toMatchObject({ priceIrr: '4446090', usesFx: false })
    expect(b.priceIrr).toBe(a.priceIrr)
  })

  it('guards: divisor ≤ 0, missing batches, missing rate, missing USD price, zero price, max, unit mismatch', () => {
    expect(run('BULK_COST', { targetMarginBp: 6000, paymentFeeBp: 4000 }, { batches: LOT }).error).toBe('DIVISOR_NON_POSITIVE')
    expect(run('BULK_COST', { targetMarginBp: 2000 }, { batches: [] }).error).toBe('MISSING_COST')
    expect(run('BULK_COST', { targetMarginBp: 2000 }, { batches: LOT, rateIrr: null }).error).toBe('MISSING_RATE')
    expect(run('BULK_COST', { targetMarginBp: 2000 }, { batches: LOT, fx: false }).error).toBe('CURRENCY_MISMATCH')
    expect(run('FX_BASED', {}, { rateIrr: null }).error).toBe('MISSING_RATE')
    expect(run('FX_BASED', {}, { usdCents: null }).error).toBe('MISSING_USD_PRICE')
    expect(run('FX_BASED', {}, { usdCents: 0n }).error).toBe('NEGATIVE_PRICE')
    expect(run('FX_BASED', { markupBp: -10_000 }).error).toBe('NEGATIVE_PRICE')
    expect(run('FX_BASED', { maxPriceIrr: '1000000' })).toMatchObject({ error: 'ABOVE_MAX', priceIrr: null, candidateIrr: '9000000' })
    expect(run('FX_BASED', {}, { fx: false }).error).toBe('CURRENCY_MISMATCH')
    expect(run('FIXED_IRR', { priceIrr: '1000' }, { fx: true }).error).toBe('CURRENCY_MISMATCH')
  })

  it('negative margins are blocked unless separately authorised; the floor applies to cost-known modes', () => {
    const neg = run('FX_BASED', { markupBp: -500 })
    expect(neg).toMatchObject({ error: 'MARGIN_BELOW_FLOOR', priceIrr: null, candidateIrr: '8550000' })
    expect(neg.marginBp).toBeLessThan(0)
    expect(run('FX_BASED', { markupBp: -500 }, { authorized: true })).toMatchObject({ error: null, priceIrr: '8550000' })
    expect(run('BULK_COST', { targetMarginBp: 1000, floorMarginBp: 1500 }, { batches: LOT }).error).toBe('MARGIN_BELOW_FLOOR')
    expect(run('FIXED_IRR', { priceIrr: '100000', costIrr: '200000' }).error).toBe('MARGIN_BELOW_FLOOR')
    expect(run('FIXED_IRR', { priceIrr: '100000' }).marginBp).toBeNull()
  })

  it('min price raises the price (clamp); payment fee counts as cost in the margin', () => {
    expect(run('FX_BASED', { minPriceIrr: '10000000' })).toMatchObject({ priceIrr: '10000000', clamped: 'min' })
    const r = run('BULK_COST', { targetMarginBp: 2000, paymentFeeBp: 500 }, { batches: LOT })
    // 720,000 / 0.75 = 960,000; margin = (960,000 − 720,000 − 48,000) / 960,000 = 20%.
    expect(r).toMatchObject({ priceIrr: '960000', marginBp: 2000 })
  })

  it('property: every price is a positive whole multiple of the increment, within one increment of the raw value', () => {
    let seed = 42
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n)
    for (let k = 0; k < 400; k++) {
      const inc = [10, 100, 1000, 10_000][rnd(4)]!
      const rounding = rnd(2) ? 'up' : 'half_up'
      const rate = `${1 + rnd(2_000_000)}.${rnd(10_000).toString().padStart(4, '0')}`
      const usd = BigInt(1 + rnd(100_000))
      const r = run('FX_BASED', { markupBp: rnd(5000), fixedFeeIrr: String(rnd(100_000)), roundingIncrementIrr: inc, rounding }, { usdCents: usd, rateIrr: rate })
      expect(r.error).toBeNull()
      const price = BigInt(r.priceIrr!)
      expect(price > 0n && price % BigInt(inc) === 0n).toBe(true)
      const raw = decimalQ(r.steps.find((s) => s.key === 'raw')!.irr)
      const diff = price * raw.d - raw.n // price − raw, scaled
      if (rounding === 'up') expect(diff >= -raw.d && diff < BigInt(inc) * raw.d + raw.d).toBe(true)
      else expect(diff * 2n <= BigInt(inc) * raw.d + raw.d && diff * 2n >= -BigInt(inc) * raw.d - raw.d).toBe(true)
      // Monotone in the rate: a higher rate never gives a lower FX price.
      const higher = run('FX_BASED', { markupBp: 0, roundingIncrementIrr: inc, rounding }, { usdCents: usd, rateIrr: String(BigInt(rate.split('.')[0]!) + 1000n), authorized: true })
      const lower = run('FX_BASED', { markupBp: 0, roundingIncrementIrr: inc, rounding }, { usdCents: usd, rateIrr: rate.split('.')[0]!, authorized: true })
      expect(BigInt(higher.priceIrr!) >= BigInt(lower.priceIrr!)).toBe(true)
    }
  })

  it('half up versus up rounding at an exact half toman', () => {
    // 0.01 USD × 1,500 IRR = 15 IRR: half up → 20, up → 20; 14 IRR: half up → 10 (below cost: only with authorisation), up → 20.
    expect(run('FX_BASED', {}, { usdCents: 1n, rateIrr: '1400' }).error).toBe('MARGIN_BELOW_FLOOR')
    expect(run('FX_BASED', {}, { usdCents: 1n, rateIrr: '1500' }).priceIrr).toBe('20')
    expect(run('FX_BASED', {}, { usdCents: 1n, rateIrr: '1400', authorized: true }).priceIrr).toBe('10')
    expect(run('FX_BASED', { rounding: 'up' }, { usdCents: 1n, rateIrr: '1400' }).priceIrr).toBe('20')
    expect(qToDecimal(decimalQ('-1.005'), 2)).toBe('-1.01')
  })
})
