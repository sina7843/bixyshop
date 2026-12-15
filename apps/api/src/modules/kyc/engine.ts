// BIXY-04 KYC policy engine (PRD §5.3): pure and deterministic. Every enabled, effective rule is evaluated
// against an immutable context snapshot; the required level is the highest one any un-waived requirement asks
// for. Product requirements (always-check, minimum level) and mandatory rules are never waived by an exception.
import {
  BASELINE_LEVEL,
  KYC_WINDOWS,
  type AmountOp,
  type ConditionResult,
  type KycAmounts,
  type KycCondition,
  levelName,
  type KycDecision,
  type KycLevelConfig,
  type KycLimits,
  type KycRuleSpec,
  type KycWindow,
  type MatchedRequirement,
  type RiskFlagKind,
} from '@bixyshop/shared'

export interface EngineRule extends KycRuleSpec {
  id: string | null
  ruleSetVersion: number | null
}

export interface ContextLine {
  packageId: string | null
  gameId: string | null
  unitPriceIrr: string
  quantity: number
  alwaysCheck: boolean
  highRisk: boolean
  minLevel: number
}

/** Everything the decision depends on; stored with the evaluation so an auditor can replay it. */
export interface KycContext {
  now: string
  customer: { level: number; accountAgeHours: number; openFlags: RiskFlagKind[] }
  lines: ContextLine[]
  /** Earlier committed orders (the current cart is added by the engine). */
  history: { previousAccountIrr: string; spendIrr: Record<KycWindow, string>; orders: Record<KycWindow, number> }
  /** Active reviewed exceptions: a rule key, or null for a broad exemption. */
  exceptions: { id: string; ruleKey: string | null }[]
}

const cmp = (op: AmountOp, actual: bigint, threshold: bigint) => (op === 'gte' ? actual >= threshold : actual > threshold)
const maxOf = (xs: bigint[]) => xs.reduce((m, x) => (x > m ? x : m), 0n)

export function amountsOf(ctx: KycContext): KycAmounts {
  const lineTotals = ctx.lines.map((l) => BigInt(l.unitPriceIrr) * BigInt(l.quantity))
  const cart = lineTotals.reduce((s, x) => s + x, 0n)
  const prev = BigInt(ctx.history.previousAccountIrr)
  const spendIrr = {} as Record<KycWindow, string>
  const orders = {} as Record<KycWindow, number>
  for (const w of KYC_WINDOWS) {
    spendIrr[w] = (BigInt(ctx.history.spendIrr[w]) + cart).toString()
    orders[w] = ctx.history.orders[w] + 1
  }
  return {
    cartTotalIrr: cart.toString(),
    maxUnitPriceIrr: maxOf(ctx.lines.map((l) => BigInt(l.unitPriceIrr))).toString(),
    maxLineTotalIrr: maxOf(lineTotals).toString(),
    accountTotalIrr: (prev + cart).toString(),
    previousAccountIrr: prev.toString(),
    spendIrr,
    orders,
  }
}

function evalCondition(c: KycCondition, ctx: KycContext, a: KycAmounts, lines: ContextLine[]): ConditionResult {
  switch (c.type) {
    case 'cart_total':
      return { type: c.type, matched: cmp(c.op, BigInt(a.cartTotalIrr), BigInt(c.amountIrr)), actual: a.cartTotalIrr, threshold: c.amountIrr }
    case 'line_unit_price': {
      const t = BigInt(c.amountIrr)
      const hit = lines.some((l) => cmp(c.op, BigInt(l.unitPriceIrr), t) || (c.extended && cmp(c.op, BigInt(l.unitPriceIrr) * BigInt(l.quantity), t)))
      const actual = maxOf(lines.map((l) => (c.extended ? BigInt(l.unitPriceIrr) * BigInt(l.quantity) : BigInt(l.unitPriceIrr))))
      return { type: c.type, matched: hit, actual: actual.toString(), threshold: c.amountIrr }
    }
    case 'sku_always_check':
      return { type: c.type, matched: lines.some((l) => l.alwaysCheck) }
    case 'sku_high_risk':
      return { type: c.type, matched: lines.some((l) => l.highRisk) }
    case 'new_customer':
      return { type: c.type, matched: ctx.customer.accountAgeHours < c.days * 24, actual: String(Math.floor(ctx.customer.accountAgeHours / 24)), threshold: String(c.days) }
    case 'rolling_spend':
      return { type: c.type, window: c.window, matched: cmp(c.op, BigInt(a.spendIrr[c.window]), BigInt(c.amountIrr)), actual: a.spendIrr[c.window], threshold: c.amountIrr }
    case 'rolling_orders':
      return { type: c.type, window: c.window, matched: a.orders[c.window] >= c.count, actual: String(a.orders[c.window]), threshold: String(c.count) }
    case 'account_total':
      return { type: c.type, matched: cmp(c.op, BigInt(a.accountTotalIrr), BigInt(c.amountIrr)), actual: a.accountTotalIrr, threshold: c.amountIrr }
    case 'risk_flag': {
      const open = ctx.customer.openFlags.filter((f) => !c.kinds.length || c.kinds.includes(f))
      return { type: c.type, matched: open.length > 0, actual: open.join(','), threshold: c.kinds.join(',') }
    }
    case 'always':
      return { type: c.type, matched: true }
    case 'group': {
      const children = c.conditions.map((x) => evalCondition(x, ctx, a, lines))
      return { type: c.type, matched: combine(c.operator, children), children }
    }
  }
}

const combine = (op: 'AND' | 'OR', rs: ConditionResult[]) => (op === 'AND' ? rs.every((r) => r.matched) : rs.some((r) => r.matched))

const inScope = (r: KycRuleSpec, l: ContextLine) =>
  (!r.scope.gameIds.length && !r.scope.packageIds.length) ||
  (!!l.packageId && r.scope.packageIds.includes(l.packageId)) ||
  (!!l.gameId && r.scope.gameIds.includes(l.gameId))

const effective = (r: KycRuleSpec, now: Date) =>
  (!r.effectiveFrom || new Date(r.effectiveFrom) <= now) && (!r.effectiveTo || now < new Date(r.effectiveTo))

/** Product requirements (PRD `sku.kyc_always_required`, `sku.minimum_kyc_level`): always-check means at least L2. */
function skuRequirements(ctx: KycContext): MatchedRequirement[] {
  const out: MatchedRequirement[] = []
  for (const l of ctx.lines) {
    const level = Math.max(l.minLevel, l.alwaysCheck ? 2 : 0)
    if (level <= BASELINE_LEVEL && !l.alwaysCheck) continue
    out.push({
      source: 'sku',
      ruleId: null,
      key: `sku:${l.packageId ?? 'line'}`,
      name: l.alwaysCheck ? 'بسته با احراز همیشگی' : 'حداقل سطح احراز بسته',
      ruleSetVersion: null,
      requiredLevel: level,
      action: 'REQUIRE_LEVEL',
      mandatory: true,
      message: 'این بسته در هر مبلغی پیش از پرداخت احراز می‌خواهد.',
      waivedBy: null,
      conditions: l.alwaysCheck ? [{ type: 'sku_always_check', matched: true }] : [],
    })
  }
  return out
}

/**
 * The limits settings (design screen «سقف‌ها و سطح احراز») as ordinary rules: a cap of the customer's level k means
 * «more than the cap needs level k + 1»; above the top level's cap the cart is held for staff review. Caps are
 * the owner's amounts; nothing here is a legal threshold.
 */
export function limitsRules(limits: KycLimits, levels: readonly KycLevelConfig[]): KycRuleSpec[] {
  const out: KycRuleSpec[] = []
  const base = { enabled: true, scope: { gameIds: [], packageIds: [] }, effectiveFrom: null, effectiveTo: null, operator: 'AND' as const, mandatory: false }
  const caps = (kind: 'cart' | 'account', on: boolean, c: KycLimits['cartCap']['caps'], prio: number) => {
    if (!on) return
    for (const k of [1, 2, 3] as const) {
      const cap = c[String(k) as '1' | '2' | '3']
      if (cap === null) continue
      const next = Math.min(k + 1, 3) as 1 | 2 | 3
      const name = levelName(levels, k)
      out.push({
        ...base,
        key: `limits.${kind}.l${k}`,
        name: kind === 'cart' ? `سقف یک خرید «${name}»` : `سقف مجموع خرید «${name}»`,
        priority: prio + k,
        conditions: [kind === 'cart' ? { type: 'cart_total', op: 'gt', amountIrr: cap } : { type: 'account_total', op: 'gt', amountIrr: cap }],
        requiredLevel: next,
        action: k === 3 ? 'REVIEW' : 'REQUIRE_LEVEL',
        message:
          kind === 'cart'
            ? `جمع این سبد از سقف یک خرید «${name}» بیشتر است.`
            : `با این سبد، مجموع خریدهای حسابتان از ابتدای عضویت از سقف «${name}» می‌گذرد.`,
      })
    }
  }
  caps('cart', limits.cartCap.on, limits.cartCap.caps, 1000)
  caps('account', limits.accountCap.on, limits.accountCap.caps, 1010)
  if (limits.verifyAll.on)
    out.push({
      ...base,
      key: 'limits.all',
      name: 'احراز برای همه‌ی خریدها',
      priority: 1020,
      conditions: [{ type: 'always' }],
      requiredLevel: limits.verifyAll.level,
      action: 'REQUIRE_LEVEL',
      message: `برای خرید از بیکسی‌شاپ احراز «${levelName(levels, limits.verifyAll.level)}» لازم است.`,
    })
  return out
}

export function evaluateKyc(rules: EngineRule[], ctx: KycContext, ruleSetVersion: number): KycDecision {
  const now = new Date(ctx.now)
  const amounts = amountsOf(ctx)
  const matched: MatchedRequirement[] = skuRequirements(ctx)
  const notMatched: KycDecision['notMatched'] = []
  for (const r of [...rules].sort((x, y) => x.priority - y.priority || x.key.localeCompare(y.key))) {
    if (!r.enabled || !effective(r, now)) continue
    const lines = ctx.lines.filter((l) => inScope(r, l))
    if (!lines.length) continue
    // A scoped rule measures its own lines: cart total = the scoped lines' total; rolling and account totals =
    // earlier spend (whole account, history is not kept per game) + the scoped lines.
    const a = lines.length === ctx.lines.length ? amounts : amountsOf({ ...ctx, lines })
    const results = r.conditions.map((c) => evalCondition(c, ctx, a, lines))
    if (!combine(r.operator, results)) {
      notMatched.push({ key: r.key, name: r.name, conditions: results })
      continue
    }
    // A mandatory rule is never waived; otherwise a rule-specific exception first, then a broad one.
    const ex = r.mandatory ? undefined : (ctx.exceptions.find((e) => e.ruleKey === r.key) ?? ctx.exceptions.find((e) => e.ruleKey === null))
    matched.push({
      source: 'rule',
      ruleId: r.id,
      key: r.key,
      name: r.name,
      ruleSetVersion: r.ruleSetVersion,
      requiredLevel: r.requiredLevel,
      action: r.action,
      mandatory: r.mandatory,
      message: r.message,
      waivedBy: ex?.id ?? null,
      conditions: results,
    })
  }
  const live = matched.filter((m) => !m.waivedBy)
  const requiredLevel = Math.max(BASELINE_LEVEL, ...live.map((m) => m.requiredLevel))
  const review = live.filter((m) => m.action === 'REVIEW')
  const outcome = review.length ? 'REVIEW_REQUIRED' : ctx.customer.level < requiredLevel ? 'KYC_REQUIRED' : 'READY_FOR_PAYMENT'
  // The customer reads the reason of the strongest requirement (a review hold first), then the lowest priority number.
  const pool = review.length ? review : live.filter((m) => m.requiredLevel === requiredLevel)
  const deciding = outcome === 'READY_FOR_PAYMENT' ? undefined : pool[0]
  return {
    outcome,
    currentLevel: ctx.customer.level,
    requiredLevel,
    paymentAllowed: outcome === 'READY_FOR_PAYMENT',
    deciding: deciding?.key ?? null,
    messageFa: deciding?.message ?? null,
    matched,
    notMatched,
    amounts,
    ruleSetVersion,
  }
}
