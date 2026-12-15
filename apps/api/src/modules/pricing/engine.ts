// BIXY-03 pricing engine (PRD §6.1–6.4). Pure: exact rational arithmetic on BigInt, no floats, no eval.
// Output is an integer IRR price rounded to a whole-toman increment, or a named error.
import type { PriceEvaluation, PriceStep, PricingError, PricingMode, RuleParams } from '@bixyshop/shared'

/** Exact fraction n/d with d > 0. */
interface Q { n: bigint; d: bigint }
const q = (n: bigint, d = 1n): Q => (d < 0n ? { n: -n, d: -d } : { n, d })
const add = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d)
const sub = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d)
const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d)
const div = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n)
const cmp = (a: Q, b: Q) => {
  const x = a.n * b.d - b.n * a.d
  return x < 0n ? -1 : x > 0n ? 1 : 0
}
const max = (a: Q, b: Q) => (cmp(a, b) >= 0 ? a : b)
const bp = (v: number) => q(BigInt(v), 10_000n)
const ONE = q(1n)
const floorDiv = (n: bigint, d: bigint) => (n >= 0n ? n / d : -((-n + d - 1n) / d))

/** "90000.5" → 900005/10. */
export function decimalQ(s: string): Q {
  const [w, f = ''] = s.split('.')
  return q(BigInt(`${w}${f}`), 10n ** BigInt(f.length))
}
/** Half-up decimal string with `scale` places (negative values keep their sign). */
export function qToDecimal(x: Q, scale = 2): string {
  const neg = x.n < 0n
  const f = 10n ** BigInt(scale)
  const v = ((neg ? -x.n : x.n) * f * 2n + x.d) / (x.d * 2n)
  const s = scale ? `${v / f}.${(v % f).toString().padStart(scale, '0')}` : `${v}`
  return neg && v !== 0n ? `-${s}` : s
}

export interface CostBatch { currency: 'USD' | 'IRR'; /** paid + fees, US cents or rial */ totalMinor: bigint; unitsReceived: number }
export interface EngineInput {
  mode: PricingMode
  params: RuleParams
  hasFxSeries: boolean
  /** Package reference USD price (cents), for FX templates. */
  usdCents: bigint | null
  /** Current IRR per 1 USD of the rule's series, decimal string, or null when none is published. */
  rateIrr: string | null
  /** Actual paid batches of the approved supplier that still hold units (BULK_COST). */
  batches: CostBatch[]
  belowFloorAuthorized: boolean
}

type P = Record<string, unknown> & { roundingIncrementIrr: number; rounding: 'half_up' | 'up'; minPriceIrr: string | null; maxPriceIrr: string | null; floorMarginBp: number }

export function evaluatePrice(i: EngineInput): PriceEvaluation {
  const p = i.params as unknown as P
  const steps: PriceStep[] = []
  const step = (key: string, v: Q) => steps.push({ key, irr: qToDecimal(v) })
  let usesFx = false
  const fail = (error: PricingError, extra: Partial<PriceEvaluation> = {}): PriceEvaluation => ({
    priceIrr: null, candidateIrr: null, error, usesFx, costIrr: null, marginBp: null, clamped: null, steps, ...extra,
  })
  const rate = () => (i.rateIrr ? decimalQ(i.rateIrr) : null)
  const template = (p as { template?: string }).template

  // Currency/unit checks: an FX formula needs a USD→IRR series, an IRR-only formula must not have one.
  const needsFx = i.mode === 'FX_BASED' || (i.mode === 'CUSTOM_FORMULA' && template === 'fx_markup_min_profit')
  const noFx = i.mode === 'FIXED_IRR' || (i.mode === 'CUSTOM_FORMULA' && template === 'irr_cost_markup')
  if ((needsFx && !i.hasFxSeries) || (noFx && i.hasFxSeries)) return fail('CURRENCY_MISMATCH')

  let raw: Q
  let cost: Q | null = null
  let feeShare = q(0n) // share of the sale price paid as a variable fee (BULK_COST)
  if (needsFx) {
    if (i.usdCents == null) return fail('MISSING_USD_PRICE')
    usesFx = true
    const r = rate()
    if (!r) return fail('MISSING_RATE')
    const base = mul(q(i.usdCents, 100n), r)
    step('base', base)
    cost = base
    const markup = mul(base, bp(p.markupBp as number))
    step('markup', markup)
    raw = add(base, markup)
    if (template === 'fx_markup_min_profit') {
      const floor = add(base, decimalQ(p.minProfitIrr as string))
      if (cmp(floor, raw) > 0) step('minProfit', sub(floor, raw))
      raw = max(raw, floor)
    }
  } else if (i.mode === 'BULK_COST') {
    if (!i.batches.length) return fail('MISSING_COST')
    // Weighted-average ACTUAL acquisition cost per received unit (PRD §6.3 B): paid, never face value.
    // USD cost × the rate; IRR cost is never multiplied by a USD rate (§6.4).
    let total = q(0n)
    let units = 0n
    for (const b of i.batches) {
      if (b.unitsReceived <= 0) continue
      units += BigInt(b.unitsReceived)
      if (b.currency === 'USD') {
        usesFx = true
        const r = i.hasFxSeries ? rate() : null
        if (!r) return fail(i.hasFxSeries ? 'MISSING_RATE' : 'CURRENCY_MISMATCH')
        total = add(total, mul(q(b.totalMinor, 100n), r))
      } else total = add(total, q(b.totalMinor))
    }
    if (units === 0n) return fail('MISSING_COST')
    const unitCost = div(total, q(units))
    step('unitCost', unitCost)
    const allocated = decimalQ(p.allocatedCostIrr as string)
    if (allocated.n) step('allocated', allocated)
    const landed = add(unitCost, allocated)
    step('landed', landed)
    cost = landed
    feeShare = bp(p.paymentFeeBp as number)
    const divisor = sub(sub(ONE, bp(p.targetMarginBp as number)), feeShare)
    if (cmp(divisor, q(0n)) <= 0) return fail('DIVISOR_NON_POSITIVE')
    raw = div(landed, divisor)
    step('grossUp', raw)
  } else if (i.mode === 'FIXED_IRR') {
    raw = decimalQ(p.priceIrr as string)
    cost = p.costIrr ? decimalQ(p.costIrr as string) : null
  } else {
    // irr_cost_markup: local IRR cost, no FX term.
    cost = decimalQ(p.costIrr as string)
    step('cost', cost)
    const markup = mul(cost, bp(p.markupBp as number))
    step('markup', markup)
    raw = add(cost, markup)
  }
  if (i.mode !== 'FIXED_IRR') {
    const fee = decimalQ((p.fixedFeeIrr as string | undefined) ?? '0')
    if (fee.n) step('fixedFee', fee)
    raw = add(raw, fee)
    step('raw', raw)
  }
  if (cmp(raw, q(0n)) <= 0) return fail('NEGATIVE_PRICE')

  // Integer IRR rounded to the increment (a whole toman by default; half up or up).
  const inc = BigInt(p.roundingIncrementIrr)
  const units = p.rounding === 'up' ? (raw.n + inc * raw.d - 1n) / (inc * raw.d) : (raw.n * 2n + inc * raw.d) / (2n * inc * raw.d)
  let price = units * inc
  if (cmp(q(price), raw) !== 0) step('rounding', sub(q(price), raw))
  let clamped: 'min' | null = null
  if (p.minPriceIrr && price < BigInt(p.minPriceIrr)) {
    step('min', q(BigInt(p.minPriceIrr) - price))
    price = BigInt(p.minPriceIrr)
    clamped = 'min'
  }
  step('price', q(price))
  if (price <= 0n) return fail('NEGATIVE_PRICE')
  // Gross margin of the SALE price: (price − cost − variable fee) / price, floored to whole bp.
  let marginBp: number | null = null
  if (cost) {
    const m = div(sub(sub(q(price), cost), mul(q(price), feeShare)), q(price))
    marginBp = Number(floorDiv(m.n * 10_000n, m.d))
  }
  const base = { candidateIrr: price.toString(), usesFx, costIrr: cost ? qToDecimal(cost) : null, marginBp, clamped }
  if (p.maxPriceIrr && price > BigInt(p.maxPriceIrr)) return fail('ABOVE_MAX', base)
  if (marginBp !== null && marginBp < p.floorMarginBp && !i.belowFloorAuthorized) return fail('MARGIN_BELOW_FLOOR', base)
  return { ...base, priceIrr: price.toString(), error: null, steps }
}
