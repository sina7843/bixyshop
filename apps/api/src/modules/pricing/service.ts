// BIXY-03 pricing service: current rates, effective rules, actual-cost basis, repricing publications, the scheduler.
// Stored prices (packages.price_irr) always come from here, with an immutable sku_prices row behind each one.
import { and, desc, eq, inArray, lte, or, sql } from 'drizzle-orm'
import { FORMULA_ERRORS, RULE_PARAMS, type PriceEvaluation, type PricingMode, type PublicationDto, type RateVersionDto, type RuleParams } from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { fxRateVersions, fxSeries, packages, pricePublications, pricingRules, skuPrices, supplierBatches, users } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { approvedSupplierOf } from '../catalog/gate'
import { evaluatePrice, type CostBatch } from './engine'

type Pkg = typeof packages.$inferSelect
export type RuleRow = typeof pricingRules.$inferSelect
/** A rule to evaluate: a stored row or a draft (simulation, save check). */
export interface RuleLike { id: string | null; mode: PricingMode; fxSeriesId: string | null; params: Record<string, unknown>; approvedBy: string | null }

export const invalid = (path: string, message: string) => new AppError('VALIDATION_FAILED', { details: [{ path, code: 'custom', message }] })

/** Validates rule params for a mode (defaults filled). */
export function parseParams(mode: PricingMode, params: unknown): RuleParams {
  const r = RULE_PARAMS[mode].safeParse(params)
  if (!r.success) throw new AppError('VALIDATION_FAILED', { details: r.error.issues.map((i) => ({ path: ['params', ...i.path].join('.'), code: i.code, message: i.message })) })
  return r.data
}

// ---- rates ----------------------------------------------------------------------------------------------

export interface CurrentRate { versionId: string; rateIrr: string; version: number; publishedAt: Date }

/** Latest published version per series. */
export async function currentRates(db: DbLike, seriesIds?: string[]) {
  const out = new Map<string, CurrentRate>()
  if (seriesIds && !seriesIds.length) return out
  const rows = await db
    .selectDistinctOn([fxRateVersions.seriesId], { seriesId: fxRateVersions.seriesId, versionId: fxRateVersions.id, rateIrr: fxRateVersions.rateIrr, version: fxRateVersions.version, publishedAt: fxRateVersions.publishedAt })
    .from(fxRateVersions)
    .where(and(eq(fxRateVersions.status, 'published'), seriesIds ? inArray(fxRateVersions.seriesId, seriesIds) : undefined))
    .orderBy(fxRateVersions.seriesId, desc(fxRateVersions.publishedAt), desc(fxRateVersions.version))
  for (const r of rows) out.set(r.seriesId, { versionId: r.versionId, rateIrr: r.rateIrr, version: r.version, publishedAt: r.publishedAt! })
  return out
}

/** Stale = no published rate within the series' period (PRD §6.2 stale-rate banner). */
export const isStale = (s: { staleAfterHours: number }, cur: CurrentRate | undefined, now = new Date()) =>
  !cur || now.getTime() - cur.publishedAt.getTime() > s.staleAfterHours * 3_600_000

export function rateDto(v: typeof fxRateVersions.$inferSelect & { proposedByName?: string | null }): RateVersionDto {
  return {
    id: v.id,
    seriesId: v.seriesId,
    version: v.version,
    rateIrr: v.rateIrr,
    status: v.status,
    reason: v.reason,
    source: v.source,
    effectiveAt: v.effectiveAt?.toISOString() ?? null,
    publishedAt: v.publishedAt?.toISOString() ?? null,
    proposedBy: v.proposedBy,
    proposedByName: v.proposedByName ?? null,
    approvedBy: v.approvedBy,
    rollbackOf: v.rollbackOf,
    publicationId: v.publicationId,
    createdAt: v.createdAt.toISOString(),
  }
}
export const versionsWithNames = (db: DbLike) =>
  db.select({ v: fxRateVersions, name: users.displayName }).from(fxRateVersions).leftJoin(users, eq(users.id, fxRateVersions.proposedBy))

// ---- rules and inputs -----------------------------------------------------------------------------------

/** Effective rule per package: newest active, unexpired package override, else the newest active game default. */
export async function effectiveRules(db: DbLike, pkgs: { id: string; gameId: string }[], now = new Date()) {
  const out = new Map<string, RuleRow>()
  if (!pkgs.length) return out
  const rows = await db
    .select()
    .from(pricingRules)
    .where(
      and(
        eq(pricingRules.status, 'active'),
        or(inArray(pricingRules.packageId, pkgs.map((p) => p.id)), inArray(pricingRules.gameId, [...new Set(pkgs.map((p) => p.gameId))])),
        sql`(${pricingRules.expiresAt} is null or ${pricingRules.expiresAt} > ${now})`,
      ),
    )
    .orderBy(desc(pricingRules.version))
  for (const p of pkgs) {
    const r = rows.find((x) => x.packageId === p.id) ?? rows.find((x) => x.gameId === p.gameId)
    if (r) out.set(p.id, r)
  }
  return out
}

/** Actual paid batches (paid + fees) of the approved supplier that still hold units: the BULK_COST basis. */
export async function costBatches(db: DbLike, pkgIds: string[]) {
  const out = new Map<string, CostBatch[]>()
  if (!pkgIds.length) return out
  const rows = await db
    .select({ packageId: supplierBatches.packageId, currency: supplierBatches.currency, paid: supplierBatches.amountPaidMinor, fees: supplierBatches.feesMinor, units: supplierBatches.unitsReceived })
    .from(supplierBatches)
    .where(
      and(
        inArray(supplierBatches.packageId, pkgIds),
        sql`${supplierBatches.supplierId} = ${approvedSupplierOf(supplierBatches.packageId)}`,
        sql`(${supplierBatches.expiresAt} is null or ${supplierBatches.expiresAt} > now())`,
        sql`${supplierBatches.unitsAvailable} + ${supplierBatches.unitsReserved} > 0`,
      ),
    )
  // ponytail: weighted by units received over batches that still hold units (DECISIONS 2026-12-15), so the price
  // moves only when a batch empties or refills: admin stock changes reprice then; BIXY-05 must do it on sale.
  for (const r of rows) out.set(r.packageId, [...(out.get(r.packageId) ?? []), { currency: r.currency, totalMinor: r.paid + r.fees, unitsReceived: r.units }])
  return out
}

export interface Evaluated { rule: RuleLike | null; ev: PriceEvaluation | null; rate: CurrentRate | null }

/** Runs the engine for packages, optionally with a what-if rate or draft rules. */
export async function evaluatePackages(
  db: DbLike,
  pkgs: Pkg[],
  opts: { now?: Date; rateOverride?: { seriesId: string; rateIrr: string }; ruleOverride?: Map<string, RuleLike> } = {},
) {
  const rules: Map<string, RuleLike> = opts.ruleOverride ?? (await effectiveRules(db, pkgs, opts.now))
  const seriesIds = [...new Set([...rules.values()].map((r) => r.fxSeriesId).filter((x): x is string => !!x))]
  const [rates, batches] = await Promise.all([currentRates(db, seriesIds), costBatches(db, pkgs.filter((p) => rules.get(p.id)?.mode === 'BULK_COST').map((p) => p.id))])
  const out = new Map<string, Evaluated>()
  for (const p of pkgs) {
    const rule = rules.get(p.id) ?? null
    if (!rule) {
      out.set(p.id, { rule: null, ev: null, rate: null })
      continue
    }
    const published = rule.fxSeriesId ? rates.get(rule.fxSeriesId) ?? null : null
    const what = opts.rateOverride && opts.rateOverride.seriesId === rule.fxSeriesId ? opts.rateOverride.rateIrr : null
    const ev = evaluatePrice({
      mode: rule.mode,
      params: parseParams(rule.mode, rule.params),
      hasFxSeries: !!rule.fxSeriesId,
      usdCents: p.usdCents,
      rateIrr: what ?? published?.rateIrr ?? null,
      batches: batches.get(p.id) ?? [],
      belowFloorAuthorized: !!rule.approvedBy,
    })
    out.set(p.id, { rule, ev, rate: what ? null : published })
  }
  return out
}

/** Packages whose rules (package override or game default) name this series: the reprice candidates. */
export async function seriesCandidates(db: DbLike, seriesId: string) {
  return db
    .select()
    .from(packages)
    .where(
      or(
        sql`${packages.id} in (select pr.package_id from pricing_rules pr where pr.fx_series_id = ${seriesId} and pr.status = 'active')`,
        sql`${packages.gameId} in (select pr.game_id from pricing_rules pr where pr.fx_series_id = ${seriesId} and pr.status = 'active')`,
        eq(packages.fxSeriesId, seriesId),
      ),
    )
}

export function publicationDto(p: typeof pricePublications.$inferSelect): PublicationDto {
  return {
    id: p.id,
    kind: p.kind,
    status: p.status as PublicationDto['status'],
    changed: p.changedCount,
    unchanged: p.unchangedCount,
    blocked: p.blockedCount,
    createdAt: p.createdAt.toISOString(),
    finishedAt: p.finishedAt?.toISOString() ?? null,
  }
}

/**
 * Re-prices packages in the caller's transaction and records one publication (the job) with an immutable
 * sku_prices row per package. Packages without any rule are left as they are.
 */
export async function repricePackages(
  tx: DbLike,
  pkgIds: string[],
  pub: { kind: string; actorUserId: string | null; reason?: string; fxRateVersionId?: string | null; ruleId?: string | null },
  now = new Date(),
) {
  const ids = [...new Set(pkgIds)].sort()
  const pkgs = ids.length ? await tx.select().from(packages).where(inArray(packages.id, ids)).orderBy(packages.id).for('update') : []
  const [publication] = await tx
    .insert(pricePublications)
    .values({ kind: pub.kind, actorUserId: pub.actorUserId, reason: pub.reason ?? null, fxRateVersionId: pub.fxRateVersionId ?? null, ruleId: pub.ruleId ?? null })
    .returning()
  const evald = await evaluatePackages(tx, pkgs, { now })
  let changed = 0
  let unchanged = 0
  let blocked = 0
  for (const p of pkgs) {
    const { rule, ev, rate } = evald.get(p.id)!
    if (!rule || !ev) {
      // Priced before but no rule applies any more (an override lapsed with nothing under it): take the price off.
      if (p.skuPriceId && p.priceIrr !== null) {
        blocked++
        const [row] = await tx
          .insert(skuPrices)
          .values({ publicationId: publication!.id, packageId: p.id, status: 'blocked', priceIrr: null, previousIrr: p.priceIrr, error: 'NO_RULE', inputs: {} })
          .returning({ id: skuPrices.id })
        await tx.update(packages).set({ priceIrr: null, skuPriceId: row!.id, fxSeriesId: null, updatedAt: now }).where(eq(packages.id, p.id))
      }
      continue
    }
    const price = ev.priceIrr ? BigInt(ev.priceIrr) : null
    if (price === null) blocked++
    else if (price === p.priceIrr) unchanged++
    else changed++
    const [row] = await tx
      .insert(skuPrices)
      .values({
        publicationId: publication!.id,
        packageId: p.id,
        ruleId: rule.id,
        fxRateVersionId: ev.usesFx ? rate?.versionId ?? null : null,
        status: price === null ? 'blocked' : 'ok',
        priceIrr: price,
        previousIrr: p.priceIrr,
        error: ev.error,
        marginBp: ev.marginBp,
        inputs: { mode: rule.mode, fxSeriesId: rule.fxSeriesId, params: rule.params, usdCents: p.usdCents?.toString() ?? null, rateIrr: ev.usesFx ? rate?.rateIrr ?? null : null, costIrr: ev.costIrr, steps: ev.steps },
      })
      .returning({ id: skuPrices.id })
    const fxSeriesId = rule.fxSeriesId && (ev.usesFx || ev.error === 'MISSING_RATE') ? rule.fxSeriesId : null
    await tx.update(packages).set({ priceIrr: price, skuPriceId: row!.id, fxSeriesId, updatedAt: now }).where(eq(packages.id, p.id))
  }
  const [done] = await tx
    .update(pricePublications)
    .set({ status: 'done', changedCount: changed, unchangedCount: unchanged, blockedCount: blocked, finishedAt: new Date() })
    .where(eq(pricePublications.id, publication!.id))
    .returning()
  if (changed + blocked) await writeAudit(tx, { actorUserId: pub.actorUserId, action: 'pricing.reprice', targetType: 'price_publication', targetId: done!.id, metadata: { kind: pub.kind, changed, unchanged, blocked } })
  return done!
}

/** Publishes an approved/immediate rate version: marks it published, then re-prices its FX-dependent packages. */
export async function publishRateVersion(tx: DbLike, versionId: string, actorUserId: string | null, now = new Date()) {
  const [v] = await tx.update(fxRateVersions).set({ status: 'published', publishedAt: now }).where(eq(fxRateVersions.id, versionId)).returning()
  const candidates = await seriesCandidates(tx, v!.seriesId)
  const pub = await repricePackages(tx, candidates.map((p) => p.id), { kind: 'rate', actorUserId, fxRateVersionId: v!.id, reason: v!.reason }, now)
  const [done] = await tx.update(fxRateVersions).set({ publicationId: pub.id }).where(eq(fxRateVersions.id, versionId)).returning()
  await writeAudit(tx, { actorUserId, action: 'pricing.rate.publish', targetType: 'fx_rate_version', targetId: versionId, metadata: { seriesId: v!.seriesId, version: v!.version, rateIrr: v!.rateIrr, publicationId: pub.id, changed: pub.changedCount, blocked: pub.blockedCount } })
  return { version: done!, publication: pub }
}

/**
 * Scheduler (in-process, every minute; idempotent under several api replicas): publishes due scheduled rates and
 * re-prices packages whose temporary override has expired.
 */
export async function runPricingSchedule(db: DbLike, now = new Date()) {
  let rates = 0
  for (;;) {
    const done = await db.transaction(async (tx) => {
      const [due] = await tx
        .select({ id: fxRateVersions.id, seriesId: fxRateVersions.seriesId })
        .from(fxRateVersions)
        .where(and(eq(fxRateVersions.status, 'scheduled'), lte(fxRateVersions.effectiveAt, now)))
        .orderBy(fxRateVersions.effectiveAt)
        .limit(1)
        .for('update', { skipLocked: true })
      if (!due) return false
      await tx.select({ id: fxSeries.id }).from(fxSeries).where(eq(fxSeries.id, due.seriesId)).for('update')
      await publishRateVersion(tx, due.id, null, now)
      return true
    })
    if (!done) break
    rates++
  }
  const lapsed = await db.execute<{ id: string }>(sql`
    select p.id from packages p join sku_prices sp on sp.id = p.sku_price_id join pricing_rules pr on pr.id = sp.rule_id
    where pr.expires_at is not null and pr.expires_at <= ${now}`)
  if (lapsed.rows.length) await db.transaction((tx) => repricePackages(tx, lapsed.rows.map((r) => r.id), { kind: 'override_expired', actorUserId: null }, now))
  return { rates, overrides: lapsed.rows.length }
}

// ---- client voice V-01 package fields → a package rule -------------------------------------------------

/** «ثابت» → FIXED_IRR (at `fixedIrr`); «از دلار» (named dollar, percent + fixed toman profit) → FX_BASED. */
export async function ruleFromLegacy(db: DbLike, p: Pkg, fixedIrr: bigint | null): Promise<Omit<RuleLike, 'id' | 'approvedBy'> | null> {
  if (p.priceMode === 'fixed') return fixedIrr != null ? { mode: 'FIXED_IRR', fxSeriesId: null, params: parseParams('FIXED_IRR', { priceIrr: fixedIrr.toString() }) } : null
  if (!p.dollarName) return null
  const [s] = await db.select({ id: fxSeries.id }).from(fxSeries).where(eq(fxSeries.name, p.dollarName))
  if (!s) throw invalid('dollarName', 'unknown dollar: create it on the rates page first')
  return { mode: 'FX_BASED', fxSeriesId: s.id, params: parseParams('FX_BASED', { markupBp: p.profitPercentBp ?? 0, fixedFeeIrr: (p.profitFixedIrr ?? 0n).toString() }) }
}

/** Next version number of a rule scope (callers hold the package/game row lock). */
export async function nextRuleVersion(db: DbLike, scope: { packageId?: string; gameId?: string }) {
  const [r] = await db
    .select({ v: sql<number>`coalesce(max(${pricingRules.version}), 0)::int` })
    .from(pricingRules)
    .where(scope.packageId ? eq(pricingRules.packageId, scope.packageId) : eq(pricingRules.gameId, scope.gameId!))
  return r!.v + 1
}

const FORM_KEYS: Partial<Record<PricingMode, string[]>> = { FIXED_IRR: ['priceIrr'], FX_BASED: ['markupBp', 'fixedFeeIrr'] }
const sameParams = (mode: PricingMode, a: unknown, b: unknown) => JSON.stringify(parseParams(mode, a)) === JSON.stringify(parseParams(mode, b))
/** A rule the package form could have written (no expiry, no below-floor approval, only form fields set). */
export function formExpressible(r: RuleRow) {
  const keys = FORM_KEYS[r.mode]
  if (!keys || r.expiresAt || r.approvedBy) return false
  const params = r.params as Record<string, unknown>
  return sameParams(r.mode, params, Object.fromEntries(keys.filter((k) => k in params).map((k) => [k, params[k]])))
}

/**
 * Writes the package rule the catalog form implies (when it differs from the effective one) and re-prices.
 * The form may only replace what it could have written: a BULK_COST/CUSTOM_FORMULA rule, an expiring override, a
 * below-floor approval or extra parameters (from the pricing page) need `rates`. Same checks as a saved rule.
 */
export async function syncLegacyRule(tx: DbLike, pkgId: string, by: { userId: string; canPrice: boolean }, fixedIrr: bigint | null) {
  const [p] = await tx.select().from(packages).where(eq(packages.id, pkgId)).for('update')
  const want = await ruleFromLegacy(tx, p!, fixedIrr)
  if (want) {
    const cur = (await effectiveRules(tx, [p!])).get(pkgId)
    const same = cur && cur.packageId === pkgId && cur.mode === want.mode && cur.fxSeriesId === want.fxSeriesId && !cur.expiresAt && sameParams(cur.mode, cur.params, want.params)
    if (!same) {
      if (cur && !by.canPrice && !formExpressible(cur)) throw new AppError('FORBIDDEN', { details: { reason: 'PRICING_RULE_MANAGED', ruleId: cur.id, mode: cur.mode } })
      const ev = (await evaluatePackages(tx, [p!], { ruleOverride: new Map([[pkgId, { id: null, ...want, approvedBy: null }]]) })).get(pkgId)!.ev!
      if (ev.error && FORMULA_ERRORS.includes(ev.error)) throw new AppError('PRICING_INVALID', { details: { packages: [{ packageId: pkgId, evaluation: ev }] } })
      if (ev.error === 'MARGIN_BELOW_FLOOR') throw new AppError('MARGIN_FLOOR', { details: { packages: [{ packageId: pkgId, evaluation: ev }] } })
      const [r] = await tx
        .insert(pricingRules)
        .values({ packageId: pkgId, version: await nextRuleVersion(tx, { packageId: pkgId }), mode: want.mode, fxSeriesId: want.fxSeriesId, params: want.params, reason: 'package form', createdBy: by.userId })
        .returning()
      await writeAudit(tx, { actorUserId: by.userId, action: 'pricing.rule.create', targetType: 'pricing_rule', targetId: r!.id, metadata: { packageId: pkgId, mode: r!.mode, version: r!.version, source: 'catalog', replaced: cur?.id ?? null } })
    }
  }
  return repricePackages(tx, [pkgId], { kind: 'package', actorUserId: by.userId })
}

/** After a cost change (new batch, approved supplier change): re-price the package if its rule is cost-based. */
export async function repriceIfCostBased(tx: DbLike, pkgId: string, actorUserId: string | null) {
  const [p] = await tx.select({ id: packages.id, gameId: packages.gameId }).from(packages).where(eq(packages.id, pkgId))
  if (!p) return null
  const rule = (await effectiveRules(tx, [p])).get(pkgId)
  return rule?.mode === 'BULK_COST' ? repricePackages(tx, [pkgId], { kind: 'cost', actorUserId }) : null
}
