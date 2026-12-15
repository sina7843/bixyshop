// Pure KYC engine tests: PRD §5.3 example table, BIXY-04 ACCEPT WHEN rules, and seeded property tests
// (order independence, monotonicity in amounts and rules, exceptions never waive mandatory checks).
// Thresholds here are arbitrary test numbers, not Iranian legal limits.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LEVELS, ruleSpecSchema, type KycCondition, type KycRuleSpec } from '@bixyshop/shared'
import { evaluateKyc, limitsRules, type ContextLine, type EngineRule, type KycContext } from './engine'

const A = '100000000' // "A": cart total threshold (test value)
const B = '40000000' // "B": one-item threshold (test value)

let n = 0
function rule(conditions: KycCondition[], o: Partial<KycRuleSpec> = {}): EngineRule {
  const spec = ruleSpecSchema.parse({ key: o.key ?? `r${++n}`, name: o.name ?? 'rule', operator: o.operator ?? 'AND', conditions, requiredLevel: o.requiredLevel ?? 2, message: o.message ?? 'msg', ...o })
  return { ...spec, id: null, ruleSetVersion: 1 }
}
const line = (unitPriceIrr: string, o: Partial<ContextLine> = {}): ContextLine => ({
  packageId: null,
  gameId: null,
  unitPriceIrr,
  quantity: 1,
  alwaysCheck: false,
  highRisk: false,
  minLevel: 0,
  ...o,
})
function ctx(lines: ContextLine[], o: { level?: number; ageHours?: number; flags?: KycContext['customer']['openFlags']; prev?: string; spend24?: string; orders24?: number; exceptions?: KycContext['exceptions']; now?: string } = {}): KycContext {
  return {
    now: o.now ?? '2026-12-15T12:00:00.000Z',
    customer: { level: o.level ?? 1, accountAgeHours: o.ageHours ?? 24 * 400, openFlags: o.flags ?? [] },
    lines,
    history: { previousAccountIrr: o.prev ?? '0', spendIrr: { '24h': o.spend24 ?? '0', '7d': o.spend24 ?? '0', '30d': o.spend24 ?? '0' }, orders: { '24h': o.orders24 ?? 0, '7d': o.orders24 ?? 0, '30d': o.orders24 ?? 0 } },
    exceptions: o.exceptions ?? [],
  }
}
const run = (rules: EngineRule[], c: KycContext) => evaluateKyc(rules, c, 1)

const totalRule = () => rule([{ type: 'cart_total', op: 'gte', amountIrr: A }], { key: 'total', requiredLevel: 2 })
const itemRule = (extended = false) => rule([{ type: 'line_unit_price', op: 'gte', amountIrr: B, extended }], { key: 'item', requiredLevel: 3 })

describe('KYC engine: ACCEPT WHEN', () => {
  it('no rule matched: only the baseline (L1) and payment is allowed', () => {
    const d = run([totalRule(), itemRule()], ctx([line('1000000')]))
    expect(d).toMatchObject({ outcome: 'READY_FOR_PAYMENT', requiredLevel: 1, paymentAllowed: true, deciding: null })
    expect(d.notMatched.map((r) => r.key)).toEqual(['item', 'total'])
  })

  it('total >= A triggers, also across several inexpensive items; just below A does not', () => {
    const cheap = Array.from({ length: 5 }, () => line('20000000'))
    const d = run([totalRule()], ctx(cheap))
    expect(d).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 2, deciding: 'total', paymentAllowed: false })
    expect(d.matched[0]!.conditions[0]).toMatchObject({ matched: true, actual: A, threshold: A })
    expect(run([totalRule()], ctx([line('99999990')])).outcome).toBe('READY_FOR_PAYMENT')
  })

  it('a single SKU >= B triggers on its own even when the cart total is small', () => {
    const d = run([totalRule(), itemRule()], ctx([line(B)]))
    expect(d).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 3, deciding: 'item' })
    expect(d.matched.map((m) => m.key)).toEqual(['item'])
    // Extended line amount only counts when the rule asks for it.
    const two = ctx([line('30000000', { quantity: 2 })])
    expect(run([itemRule(false)], two).outcome).toBe('READY_FOR_PAYMENT')
    expect(run([itemRule(true)], two)).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 3 })
  })

  it('an always-check SKU triggers at any price (product requirement, at least L2)', () => {
    const d = run([], ctx([line('10', { alwaysCheck: true })]))
    expect(d).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 2 })
    expect(d.matched[0]).toMatchObject({ source: 'sku', mandatory: true })
    expect(run([], ctx([line('10', { minLevel: 3 })])).requiredLevel).toBe(3)
    expect(run([], ctx([line('10', { alwaysCheck: true })], { level: 2 })).outcome).toBe('READY_FOR_PAYMENT')
  })

  it('A AND flag only when both match; OR when either matches', () => {
    const conds: KycCondition[] = [{ type: 'cart_total', op: 'gte', amountIrr: A }, { type: 'sku_high_risk' }]
    const and = rule(conds, { operator: 'AND', requiredLevel: 3 })
    const or = rule(conds, { operator: 'OR', requiredLevel: 3 })
    const big = line(A)
    const risky = line('1000', { highRisk: true })
    const both = line(A, { highRisk: true })
    expect(run([and], ctx([big])).requiredLevel).toBe(1)
    expect(run([and], ctx([risky])).requiredLevel).toBe(1)
    expect(run([and], ctx([both])).requiredLevel).toBe(3)
    expect(run([or], ctx([big])).requiredLevel).toBe(3)
    expect(run([or], ctx([risky])).requiredLevel).toBe(3)
    expect(run([or], ctx([line('1000')])).requiredLevel).toBe(1)
    // Nested group: total >= A AND (new customer OR high risk).
    const nested = rule([{ type: 'cart_total', op: 'gte', amountIrr: A }, { type: 'group', operator: 'OR', conditions: [{ type: 'new_customer', days: 30 }, { type: 'sku_high_risk' }] }])
    expect(run([nested], ctx([big])).requiredLevel).toBe(1)
    expect(run([nested], ctx([big], { ageHours: 24 })).requiredLevel).toBe(2)
  })

  it('rolling spend catches split orders that are each below the threshold', () => {
    const rolling = rule([{ type: 'rolling_spend', window: '24h', op: 'gte', amountIrr: A }], { key: 'rolling' })
    // Three earlier orders of 30,000,000 IRR in the last 24 h + this 30,000,000 cart = 120,000,000 >= A.
    expect(run([totalRule(), rolling], ctx([line('30000000')], { spend24: '90000000', orders24: 3 }))).toMatchObject({ outcome: 'KYC_REQUIRED', deciding: 'rolling' })
    expect(run([totalRule(), rolling], ctx([line('30000000')], { spend24: '60000000', orders24: 2 })).outcome).toBe('READY_FOR_PAYMENT')
    const velocity = rule([{ type: 'rolling_orders', window: '24h', count: 4 }], { key: 'velocity' })
    expect(run([velocity], ctx([line('1000')], { orders24: 3 })).outcome).toBe('KYC_REQUIRED')
  })

  it('highest level wins when two rules trigger at once (no accidental downgrade)', () => {
    const d = run([totalRule(), itemRule()], ctx([line(A)]))
    expect(d).toMatchObject({ requiredLevel: 3, deciding: 'item' })
    expect(d.matched.map((m) => [m.key, m.requiredLevel])).toEqual([['item', 3], ['total', 2]])
  })

  it('REVIEW holds the cart for staff even at the required level', () => {
    const hold = rule([{ type: 'risk_flag', kinds: ['chargeback'] }], { key: 'hold', action: 'REVIEW', requiredLevel: 2 })
    expect(run([hold], ctx([line('1000')], { level: 3, flags: ['chargeback'] }))).toMatchObject({ outcome: 'REVIEW_REQUIRED', paymentAllowed: false })
    expect(run([hold], ctx([line('1000')], { level: 3, flags: ['manual'] })).outcome).toBe('READY_FOR_PAYMENT')
  })

  it('exceptions: a specific one waives its non-mandatory rule; a broad one never waives mandatory rules or product requirements', () => {
    const mandatory = rule([{ type: 'cart_total', op: 'gte', amountIrr: A }], { key: 'legal', mandatory: true, requiredLevel: 3 })
    const soft = totalRule()
    const c = (ex: KycContext['exceptions']) => ctx([line(A, { alwaysCheck: true })], { exceptions: ex })
    const broad = run([mandatory, soft], c([{ id: 'e1', ruleKey: null }]))
    expect(broad.requiredLevel).toBe(3)
    expect(broad.matched.find((m) => m.key === 'legal')!.waivedBy).toBeNull()
    expect(broad.matched.find((m) => m.key === 'total')!.waivedBy).toBe('e1')
    expect(broad.matched.find((m) => m.source === 'sku')!.waivedBy).toBeNull()
    const named = run([mandatory], c([{ id: 'e2', ruleKey: 'legal' }]))
    expect(named.requiredLevel).toBe(3)
    // Without the mandatory rule the SKU's L2 still stands.
    expect(run([soft], c([{ id: 'e3', ruleKey: 'total' }])).requiredLevel).toBe(2)
  })

  it('disabled rules, effective dates and scope', () => {
    const now = '2026-12-15T12:00:00.000Z'
    expect(run([rule([{ type: 'always' }], { enabled: false })], ctx([line('1')], { now })).requiredLevel).toBe(1)
    expect(run([rule([{ type: 'always' }], { effectiveFrom: '2026-12-16T00:00:00.000Z' })], ctx([line('1')], { now })).requiredLevel).toBe(1)
    expect(run([rule([{ type: 'always' }], { effectiveTo: '2026-12-15T12:00:00.000Z' })], ctx([line('1')], { now })).requiredLevel).toBe(1)
    expect(run([rule([{ type: 'always' }], { effectiveFrom: '2026-12-01T00:00:00.000Z', effectiveTo: '2027-01-01T00:00:00.000Z' })], ctx([line('1')], { now })).requiredLevel).toBe(2)
    const g = '11111111-1111-4111-8111-111111111111'
    const scoped = rule([{ type: 'line_unit_price', op: 'gte', amountIrr: '1000', extended: false }], { scope: { gameIds: [g], packageIds: [] } })
    expect(run([scoped], ctx([line('5000')])).requiredLevel).toBe(1)
    expect(run([scoped], ctx([line('5000', { gameId: g })])).requiredLevel).toBe(2)
    // Line conditions look only at lines in scope.
    expect(run([scoped], ctx([line('10', { gameId: g }), line('5000')])).requiredLevel).toBe(1)
  })

  it('limits settings become rules: per-purchase cap, account cap from sign-up, verify-all', () => {
    const rules = limitsRules(
      {
        cartCap: { on: true, caps: { '1': '10000000', '2': '50000000', '3': '200000000' } },
        accountCap: { on: true, caps: { '1': '100000000', '2': null, '3': null } },
        verifyAll: { on: false, level: 2 },
      },
      DEFAULT_LEVELS,
    ).map((r) => ({ ...r, id: null, ruleSetVersion: 1 }))
    expect(run(rules, ctx([line('10000000')])).requiredLevel).toBe(1) // equal to the cap is allowed
    expect(run(rules, ctx([line('10000010')]))).toMatchObject({ requiredLevel: 2, deciding: 'limits.cart.l1' })
    expect(run(rules, ctx([line('60000000')])).requiredLevel).toBe(3)
    expect(run(rules, ctx([line('210000000')], { level: 3 })).outcome).toBe('REVIEW_REQUIRED')
    expect(run(rules, ctx([line('5000000')], { prev: '97000000' }))).toMatchObject({ requiredLevel: 2, deciding: 'limits.account.l1' })
    const all = limitsRules({ cartCap: { on: false, caps: { '1': null, '2': null, '3': null } }, accountCap: { on: false, caps: { '1': null, '2': null, '3': null } }, verifyAll: { on: true, level: 2 } }, DEFAULT_LEVELS)
    expect(run(all.map((r) => ({ ...r, id: null, ruleSetVersion: 1 })), ctx([line('10')])).messageFa).toBe('برای خرید از بیکسی‌شاپ احراز «سطح ۱» لازم است.')
  })
})

// ---- seeded properties ---------------------------------------------------------------------------------------

function prng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
function randomRule(r: () => number, i: number): EngineRule {
  const amt = () => String(Math.floor(r() * 50) * 2_000_000 + 10)
  const leaves: KycCondition[] = [
    { type: 'cart_total', op: r() < 0.5 ? 'gte' : 'gt', amountIrr: amt() },
    { type: 'line_unit_price', op: 'gte', amountIrr: amt(), extended: r() < 0.5 },
    { type: 'sku_high_risk' },
    { type: 'rolling_spend', window: '24h', op: 'gte', amountIrr: amt() },
    { type: 'account_total', op: 'gt', amountIrr: amt() },
  ]
  const pick = () => leaves[Math.floor(r() * leaves.length)]!
  return rule([pick(), pick()], { key: `p${i}`, operator: r() < 0.5 ? 'AND' : 'OR', requiredLevel: (1 + Math.floor(r() * 3)) as 1 | 2 | 3, action: r() < 0.1 ? 'REVIEW' : 'REQUIRE_LEVEL', mandatory: r() < 0.3, priority: Math.floor(r() * 5) })
}
function randomCtx(r: () => number): KycContext {
  const lines = Array.from({ length: 1 + Math.floor(r() * 4) }, () => line(String(Math.floor(r() * 30) * 1_000_000 + 10), { quantity: 1 + Math.floor(r() * 3), highRisk: r() < 0.2 }))
  return ctx(lines, { level: 1 + Math.floor(r() * 3), spend24: String(Math.floor(r() * 40) * 1_000_000), prev: String(Math.floor(r() * 80) * 1_000_000) })
}

describe('KYC engine: properties (seeded)', () => {
  it('the decision does not depend on rule order', () => {
    const r = prng(42)
    for (let t = 0; t < 300; t++) {
      const rules = Array.from({ length: 6 }, (_, i) => randomRule(r, i))
      const c = randomCtx(r)
      const a = run(rules, c)
      const b = run([...rules].reverse(), c)
      expect([b.outcome, b.requiredLevel, b.deciding]).toEqual([a.outcome, a.requiredLevel, a.deciding])
    }
  })

  it('raising a price never lowers the required level; adding a rule never lowers it', () => {
    const r = prng(7)
    for (let t = 0; t < 300; t++) {
      const rules = Array.from({ length: 5 }, (_, i) => randomRule(r, i))
      const c = randomCtx(r)
      const base = run(rules, c).requiredLevel
      const i = Math.floor(r() * c.lines.length)
      const bigger = { ...c, lines: c.lines.map((l, j) => (j === i ? { ...l, unitPriceIrr: (BigInt(l.unitPriceIrr) + 5_000_000n).toString() } : l)) }
      expect(run(rules, bigger).requiredLevel).toBeGreaterThanOrEqual(base)
      expect(run([...rules, randomRule(r, 99)], c).requiredLevel).toBeGreaterThanOrEqual(base)
    }
  })

  it('the required level is the maximum of the un-waived matched requirements, and exceptions never lower it below the mandatory ones', () => {
    const r = prng(99)
    for (let t = 0; t < 300; t++) {
      const rules = Array.from({ length: 6 }, (_, i) => randomRule(r, i))
      const c = { ...randomCtx(r), exceptions: [{ id: 'broad', ruleKey: null }] }
      const d = run(rules, c)
      const live = d.matched.filter((m) => !m.waivedBy)
      expect(d.requiredLevel).toBe(Math.max(1, ...live.map((m) => m.requiredLevel)))
      expect(d.matched.filter((m) => m.mandatory).every((m) => m.waivedBy === null)).toBe(true)
      expect(d.paymentAllowed).toBe(d.outcome === 'READY_FOR_PAYMENT')
      if (d.outcome === 'READY_FOR_PAYMENT') expect(c.customer.level).toBeGreaterThanOrEqual(d.requiredLevel)
    }
  })
})

describe('KYC engine: scope', () => {
  it('a scoped cart-total rule measures only its scoped lines; a broad exemption never waives a rule made mandatory later', () => {
    const [x, y] = ['00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b']
    const scoped = rule([{ type: 'cart_total', op: 'gte', amountIrr: A }], { key: 'game-x', scope: { gameIds: [x], packageIds: [] } })
    const cheapX = line('1000', { gameId: x })
    const bigOther = line(A, { gameId: y })
    const d = run([scoped], ctx([cheapX, bigOther]))
    expect(d.outcome).toBe('READY_FOR_PAYMENT')
    expect(d.notMatched[0]!.conditions[0]).toMatchObject({ matched: false, actual: '1000' })
    expect(d.amounts.cartTotalIrr).toBe((BigInt(A) + 1000n).toString()) // the decision still reports the whole cart
    expect(run([scoped], ctx([line(A, { gameId: x }), bigOther])).outcome).toBe('KYC_REQUIRED')
    // An exception granted for a rule key while it was optional does not survive the rule becoming mandatory.
    const ex = [{ id: 'e1', ruleKey: 'total' }, { id: 'e2', ruleKey: null }]
    expect(run([totalRule()], ctx([line(A)], { exceptions: ex })).outcome).toBe('READY_FOR_PAYMENT')
    const mandatory = rule([{ type: 'cart_total', op: 'gte', amountIrr: A }], { key: 'total', mandatory: true })
    expect(run([mandatory], ctx([line(A)], { exceptions: ex }))).toMatchObject({ outcome: 'KYC_REQUIRED', matched: [{ key: 'total', waivedBy: null }] })
  })
})
