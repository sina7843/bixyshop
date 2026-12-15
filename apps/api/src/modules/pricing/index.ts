// BIXY-03 admin pricing and FX API (PRD §6, §11): named USD→IRR rates with preview, second approval, schedule
// and rollback-as-new-version; versioned game/package rules; simulation; price history. Staff + MFA; `rates`
// changes rates and rules, `edit` may read and simulate (package form), below-floor approvals need `settings`.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, count, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm'
import {
  FORMULA_ERRORS,
  decisionBody,
  ratePreviewBody,
  ratePublishBody,
  ruleBody,
  seriesCreateBody,
  seriesUpdateBody,
  simulateBody,
  type FxSeriesDto,
  type Permission,
  type PriceEvaluation,
  type RatePreview,
} from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { fxRateVersions, fxSeries, games, packages, pricePublications, pricingRules, skuPrices } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { requirePermission, requireStaff } from '../../core/auth-hooks'
import { decimalQ } from './engine'
import {
  currentRates,
  evaluatePackages,
  invalid,
  isStale,
  nextRuleVersion,
  parseParams,
  publicationDto,
  publishRateVersion,
  rateDto,
  repricePackages,
  seriesCandidates,
  versionsWithNames,
  type RuleLike,
  type RuleRow,
} from './service'
import { quoteRoutes } from './quotes'

type Pkg = typeof packages.$inferSelect

const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}
const actor = (req: FastifyRequest) => ({ actorUserId: req.session!.user.id, ipHash: req.ipHash })
const isUniqueViolation = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } }
  return x?.code === '23505' || x?.cause?.code === '23505'
}
const anyOf = (perms: Permission[]) => async (req: FastifyRequest) => {
  await requireStaff(req)
  if (!perms.some((p) => req.session!.user.permissions.includes(p))) throw new AppError('FORBIDDEN')
}
/** (b − a) / a in basis points, toward zero; null without a base. */
function changeBp(a: string | bigint | null, b: string | bigint | null): number | null {
  if (a == null || b == null) return null
  const x = decimalQ(String(a))
  const y = decimalQ(String(b))
  if (x.n === 0n) return null
  return Number(((y.n * x.d - x.n * y.d) * 10_000n) / (x.n * y.d))
}
const LARGE_CHANGE_BP = 1000

const ruleDto = (r: RuleRow) => ({
  id: r.id,
  scope: r.packageId ? 'package' : 'game',
  gameId: r.gameId,
  packageId: r.packageId,
  version: r.version,
  mode: r.mode,
  fxSeriesId: r.fxSeriesId,
  params: r.params,
  reason: r.reason,
  expiresAt: r.expiresAt?.toISOString() ?? null,
  status: r.status,
  approvedBy: r.approvedBy,
  createdBy: r.createdBy,
  createdAt: r.createdAt.toISOString(),
})

async function seriesList(db: DbLike): Promise<FxSeriesDto[]> {
  const [series, rates, linked, pending] = await Promise.all([
    db.select().from(fxSeries).orderBy(fxSeries.createdAt),
    currentRates(db),
    db.select({ id: packages.fxSeriesId, n: count() }).from(packages).where(isNotNull(packages.fxSeriesId)).groupBy(packages.fxSeriesId),
    versionsWithNames(db).where(inArray(fxRateVersions.status, ['pending_approval', 'scheduled'])).orderBy(fxRateVersions.createdAt),
  ])
  const now = new Date()
  const byId = new Map<string, ReturnType<typeof rateDto>>()
  if (rates.size) {
    const rows = await versionsWithNames(db).where(inArray(fxRateVersions.id, [...rates.values()].map((r) => r.versionId)))
    for (const r of rows) byId.set(r.v.seriesId, rateDto({ ...r.v, proposedByName: r.name }))
  }
  return series.map((s) => {
    const cur = rates.get(s.id)
    const stale = isStale(s, cur, now)
    return {
      id: s.id,
      name: s.name,
      method: s.method,
      staleAfterHours: s.staleAfterHours,
      pauseWhenStale: s.pauseWhenStale,
      approvalThresholdBp: s.approvalThresholdBp,
      current: byId.get(s.id) ?? null,
      stale,
      paused: stale && s.pauseWhenStale,
      linkedPackages: linked.find((l) => l.id === s.id)?.n ?? 0,
      pending: pending.filter((p) => p.v.seriesId === s.id).map((p) => rateDto({ ...p.v, proposedByName: p.name })),
    }
  })
}

async function preview(db: DbLike, seriesId: string, rateIrr: string): Promise<RatePreview> {
  const [s] = await db.select().from(fxSeries).where(eq(fxSeries.id, seriesId))
  if (!s) throw new AppError('NOT_FOUND')
  const cur = (await currentRates(db, [seriesId])).get(seriesId)
  const cands = await seriesCandidates(db, seriesId)
  const gameRows = cands.length ? await db.select({ id: games.id, nameEn: games.nameEn }).from(games).where(inArray(games.id, [...new Set(cands.map((p) => p.gameId))])) : []
  const next = await evaluatePackages(db, cands, { rateOverride: { seriesId, rateIrr } })
  const rows = cands
    .map((p) => ({ p, e: next.get(p.id)! }))
    .filter(({ e }) => e.rule?.fxSeriesId === seriesId && e.ev && (e.ev.usesFx || e.ev.error === 'MISSING_RATE'))
    .map(({ p, e }) => {
      const ev = e.ev!
      const c = changeBp(p.priceIrr, ev.priceIrr)
      return {
        packageId: p.id,
        label: p.label,
        gameName: gameRows.find((g) => g.id === p.gameId)?.nameEn ?? '',
        mode: e.rule!.mode,
        oldIrr: p.priceIrr?.toString() ?? null,
        newIrr: ev.priceIrr,
        changeBp: c,
        marginBp: ev.marginBp,
        error: ev.error,
        large: c !== null && Math.abs(c) >= LARGE_CHANGE_BP,
      }
    })
  const rateChange = cur ? changeBp(cur.rateIrr, rateIrr) : null
  return {
    seriesId,
    currentRateIrr: cur?.rateIrr ?? null,
    proposedRateIrr: rateIrr,
    changeBp: rateChange,
    requiresApproval: (await referenceRates(db, seriesId, new Date())).some((r) => Math.abs(changeBp(r, rateIrr) ?? 0) >= s.approvalThresholdBp),
    rows,
    marginViolations: rows.filter((r) => r.error === 'MARGIN_BELOW_FLOOR').length,
    largeChanges: rows.filter((r) => r.large).length,
  }
}

/** Rates a proposal is compared with: published within 24 h, the one current 24 h ago, and scheduled ones. */
async function referenceRates(db: DbLike, seriesId: string, now: Date) {
  const since = new Date(now.getTime() - 86_400_000)
  const r = await db.execute<{ rate_irr: string }>(sql`
    select rate_irr from fx_rate_versions where series_id = ${seriesId} and (status = 'scheduled' or (status = 'published' and published_at >= ${since}))
    union all
    (select rate_irr from fx_rate_versions where series_id = ${seriesId} and status = 'published' and published_at < ${since} order by published_at desc, version desc limit 1)`)
  return r.rows.map((x) => x.rate_irr)
}

/** Packages a rule would price: the package, or the game's packages without an active override of their own. */
async function ruleTargets(db: DbLike, scope: { packageId?: string; gameId?: string }) {
  if (scope.packageId) return db.select().from(packages).where(eq(packages.id, scope.packageId))
  return db
    .select()
    .from(packages)
    .where(
      and(
        eq(packages.gameId, scope.gameId!),
        sql`not exists (select 1 from pricing_rules pr where pr.package_id = ${packages.id} and pr.status = 'active' and (pr.expires_at is null or pr.expires_at > now()))`,
      ),
    )
}

/** Static currency/unit check (also for a game default with no packages yet). */
function checkCurrency(mode: string, params: Record<string, unknown>, fxSeriesId: string | null) {
  const fx = mode === 'FX_BASED' || (mode === 'CUSTOM_FORMULA' && params.template === 'fx_markup_min_profit')
  const irr = mode === 'FIXED_IRR' || (mode === 'CUSTOM_FORMULA' && params.template === 'irr_cost_markup')
  if ((fx && !fxSeriesId) || (irr && fxSeriesId)) throw new AppError('PRICING_INVALID', { details: { error: 'CURRENCY_MISMATCH' } })
}

export async function pricingRoutes(app: FastifyInstance): Promise<void> {
  const rates = { preHandler: requirePermission('rates') }
  const read = { preHandler: anyOf(['rates', 'edit']) }

  // ---- named dollars (rate series) -------------------------------------------------------------------

  app.get('/api/admin/rates', read, async () => {
    const [series, log] = await Promise.all([
      seriesList(app.db),
      app.db
        .select({ v: fxRateVersions, name: sql<string | null>`(select u.display_name from users u where u.id = ${fxRateVersions.proposedBy})`, seriesName: fxSeries.name, pub: pricePublications })
        .from(fxRateVersions)
        .innerJoin(fxSeries, eq(fxSeries.id, fxRateVersions.seriesId))
        .leftJoin(pricePublications, eq(pricePublications.id, fxRateVersions.publicationId))
        .orderBy(desc(fxRateVersions.createdAt))
        .limit(30),
    ])
    return {
      series,
      log: log.map((r) => ({ ...rateDto({ ...r.v, proposedByName: r.name }), seriesName: r.seriesName, publication: r.pub ? publicationDto(r.pub) : null })),
    }
  })

  app.post('/api/admin/rates/dollars', rates, async (req, reply) => {
    const b = seriesCreateBody.parse(req.body)
    // Mock-only stage: no live rate feed is approved or configured, so only manual dollars can be saved.
    if (b.method === 'service') throw new AppError('CONFLICT', { details: { reason: 'RATE_SERVICE_NOT_CONFIGURED' } })
    if (!b.rateIrr) throw invalid('rateIrr', 'a manual dollar needs its first rate')
    try {
      const out = await app.db.transaction(async (tx) => {
        const [s] = await tx.insert(fxSeries).values({ name: b.name, method: b.method, staleAfterHours: b.staleAfterHours, pauseWhenStale: b.pauseWhenStale, approvalThresholdBp: b.approvalThresholdBp, createdBy: req.session!.user.id }).returning()
        await writeAudit(tx, { ...actor(req), action: 'pricing.series.create', targetType: 'fx_series', targetId: s!.id, metadata: { name: b.name, method: b.method, rateIrr: b.rateIrr } })
        const [v] = await tx.insert(fxRateVersions).values({ seriesId: s!.id, version: 1, rateIrr: b.rateIrr!, reason: 'first rate', status: 'scheduled', proposedBy: req.session!.user.id }).returning()
        await publishRateVersion(tx, v!.id, req.session!.user.id)
        return s!
      })
      return reply.status(201).send({ series: (await seriesList(app.db)).find((s) => s.id === out.id) })
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('CONFLICT', { details: { reason: 'NAME_TAKEN' } })
      throw e
    }
  })

  // Threshold, stale period and pause are the controls on rate changes: `settings`, not the `rates` operator.
  app.patch<{ Params: { id: string } }>('/api/admin/rates/dollars/:id', { preHandler: requirePermission('settings') }, async (req) => {
    const id = uuidParam(req.params.id)
    const b = seriesUpdateBody.parse(req.body)
    await app.db.transaction(async (tx) => {
      const [s] = await tx.update(fxSeries).set(b).where(eq(fxSeries.id, id)).returning()
      if (!s) throw new AppError('NOT_FOUND')
      await writeAudit(tx, { ...actor(req), action: 'pricing.series.update', targetType: 'fx_series', targetId: id, metadata: b })
    })
    return { series: (await seriesList(app.db)).find((s) => s.id === id) }
  })

  // ---- rate versions: preview → publish (now / scheduled / second approval) -------------------------

  app.post('/api/admin/exchange-rates/preview', rates, async (req) => {
    const b = ratePreviewBody.parse(req.body)
    return { preview: await preview(app.db, b.seriesId, b.rateIrr) }
  })

  app.post('/api/admin/exchange-rates/publish', rates, async (req, reply) => {
    const b = ratePublishBody.parse(req.body)
    const me = req.session!.user.id
    const now = new Date()
    if (b.effectiveAt && b.effectiveAt.getTime() > now.getTime() + 30 * 86_400_000) throw invalid('effectiveAt', 'at most 30 days ahead')
    const out = await app.db.transaction(async (tx) => {
      // The series lock serialises versions of one dollar (version numbers, approval decisions, publishing).
      const [s] = await tx.select().from(fxSeries).where(eq(fxSeries.id, b.seriesId)).for('update')
      if (!s) throw new AppError('NOT_FOUND')
      if (b.rollbackOf) {
        const [old] = await tx.select().from(fxRateVersions).where(and(eq(fxRateVersions.id, b.rollbackOf), eq(fxRateVersions.seriesId, s.id)))
        if (!old || old.status !== 'published') throw invalid('rollbackOf', 'not a published version of this dollar')
        if (changeBp(old.rateIrr, b.rateIrr) !== 0) throw invalid('rateIrr', 'a rollback republishes the old rate exactly')
      }
      const cur = (await currentRates(tx, [s.id])).get(s.id)
      const c = cur ? changeBp(cur.rateIrr, b.rateIrr) : null
      // Measured against every rate live in the last 24 h and every scheduled one, so neither small steps nor
      // several schedules add up to a large change without a second person.
      const refs = (await referenceRates(tx, s.id, now)).map((r) => Math.abs(changeBp(r, b.rateIrr) ?? 0))
      const needsApproval = refs.some((x) => x >= s.approvalThresholdBp)
      const later = b.effectiveAt && b.effectiveAt > now
      const [{ v: version }] = (await tx.select({ v: sql<number>`coalesce(max(${fxRateVersions.version}), 0)::int` }).from(fxRateVersions).where(eq(fxRateVersions.seriesId, s.id))) as [{ v: number }]
      const [v] = await tx
        .insert(fxRateVersions)
        .values({
          seriesId: s.id,
          version: version + 1,
          rateIrr: b.rateIrr,
          reason: b.reason,
          source: b.source ?? null,
          rollbackOf: b.rollbackOf ?? null,
          status: needsApproval ? 'pending_approval' : 'scheduled',
          effectiveAt: b.effectiveAt ?? null,
          proposedBy: me,
        })
        .returning()
      await writeAudit(tx, { ...actor(req), action: 'pricing.rate.propose', targetType: 'fx_rate_version', targetId: v!.id, metadata: { seriesId: s.id, version: v!.version, rateIrr: b.rateIrr, previousRateIrr: cur?.rateIrr ?? null, changeBp: c, needsApproval, effectiveAt: b.effectiveAt?.toISOString() ?? null, rollbackOf: b.rollbackOf ?? null } })
      if (needsApproval || later) return { version: v!, publication: null }
      return publishRateVersion(tx, v!.id, me, now)
    })
    return reply.status(201).send({ version: rateDto(out.version), publication: out.publication ? publicationDto(out.publication) : null })
  })

  app.post<{ Params: { id: string } }>('/api/admin/exchange-rates/versions/:id/decision', rates, async (req) => {
    const id = uuidParam(req.params.id)
    const b = decisionBody.parse(req.body)
    const me = req.session!.user.id
    const now = new Date()
    const out = await app.db.transaction(async (tx) => {
      const [ref] = await tx.select({ seriesId: fxRateVersions.seriesId }).from(fxRateVersions).where(eq(fxRateVersions.id, id))
      if (!ref) throw new AppError('NOT_FOUND')
      await tx.select({ id: fxSeries.id }).from(fxSeries).where(eq(fxSeries.id, ref.seriesId)).for('update')
      const [v] = await tx.select().from(fxRateVersions).where(eq(fxRateVersions.id, id))
      if (v!.status !== 'pending_approval') throw new AppError('CONFLICT', { details: { reason: 'STATUS', status: v!.status } })
      // Second approval: the proposer never approves their own large change (PRD §6.2, RBAC-01).
      if (v!.proposedBy === me) throw new AppError('SEPARATION_OF_DUTIES')
      const later = v!.effectiveAt && v!.effectiveAt > now
      const [d] = await tx
        .update(fxRateVersions)
        .set({ status: b.decision === 'rejected' ? 'rejected' : 'scheduled', approvedBy: me, decidedAt: now, decisionNote: b.note ?? null })
        .where(eq(fxRateVersions.id, id))
        .returning()
      await writeAudit(tx, { ...actor(req), action: `pricing.rate.${b.decision}`, targetType: 'fx_rate_version', targetId: id, metadata: { seriesId: v!.seriesId, version: v!.version, rateIrr: v!.rateIrr } })
      if (b.decision === 'rejected' || later) return { version: d!, publication: null }
      return publishRateVersion(tx, id, me, now)
    })
    return { version: rateDto(out.version), publication: out.publication ? publicationDto(out.publication) : null }
  })

  app.get<{ Params: { id: string } }>('/api/admin/pricing/publications/:id', read, async (req) => {
    const [p] = await app.db.select().from(pricePublications).where(eq(pricePublications.id, uuidParam(req.params.id)))
    if (!p) throw new AppError('NOT_FOUND')
    return { publication: publicationDto(p) }
  })

  // ---- rules: game defaults and package overrides ---------------------------------------------------

  app.get<{ Params: { id: string } }>('/api/admin/pricing/packages/:id', read, async (req) => {
    const id = uuidParam(req.params.id)
    const [p] = await app.db.select().from(packages).where(eq(packages.id, id))
    if (!p) throw new AppError('NOT_FOUND')
    const [rules, history, evald] = await Promise.all([
      app.db.select().from(pricingRules).where(or(eq(pricingRules.packageId, id), eq(pricingRules.gameId, p.gameId))).orderBy(desc(pricingRules.createdAt)),
      app.db
        .select({ s: skuPrices, kind: pricePublications.kind })
        .from(skuPrices)
        .innerJoin(pricePublications, eq(pricePublications.id, skuPrices.publicationId))
        .where(eq(skuPrices.packageId, id))
        .orderBy(desc(skuPrices.createdAt))
        .limit(30),
      evaluatePackages(app.db, [p]),
    ])
    const e = evald.get(id)!
    return {
      packageId: id,
      gameId: p.gameId,
      usdCents: p.usdCents?.toString() ?? null,
      priceIrr: p.priceIrr?.toString() ?? null,
      fxSeriesId: p.fxSeriesId,
      effectiveRuleId: e.rule?.id ?? null,
      evaluation: e.ev,
      rate: e.rate ? { versionId: e.rate.versionId, rateIrr: e.rate.rateIrr, version: e.rate.version } : null,
      rules: rules.map(ruleDto),
      history: history.map(({ s, kind }) => ({
        id: s.id,
        kind,
        publicationId: s.publicationId,
        ruleId: s.ruleId,
        fxRateVersionId: s.fxRateVersionId,
        status: s.status,
        priceIrr: s.priceIrr?.toString() ?? null,
        previousIrr: s.previousIrr?.toString() ?? null,
        error: s.error,
        marginBp: s.marginBp,
        createdAt: s.createdAt.toISOString(),
      })),
    }
  })

  async function saveRule(req: FastifyRequest, scope: { packageId?: string; gameId?: string }) {
    const b = ruleBody.parse(req.body)
    const params = parseParams(b.mode, b.params) as unknown as Record<string, unknown>
    if (scope.gameId && b.expiresAt) throw invalid('expiresAt', 'only a package override can expire')
    if (b.expiresAt && b.expiresAt <= new Date()) throw invalid('expiresAt', 'must be in the future')
    checkCurrency(b.mode, params, b.fxSeriesId)
    if (b.fxSeriesId && !(await app.db.select({ id: fxSeries.id }).from(fxSeries).where(eq(fxSeries.id, b.fxSeriesId))).length) throw invalid('fxSeriesId', 'unknown dollar')
    const me = req.session!.user.id
    return app.db.transaction(async (tx) => {
      // Lock the rule owner so versions are numbered in order.
      if (scope.packageId) {
        if (!(await tx.select({ id: packages.id }).from(packages).where(eq(packages.id, scope.packageId)).for('update')).length) throw new AppError('NOT_FOUND')
      } else if (!(await tx.select({ id: games.id }).from(games).where(eq(games.id, scope.gameId!)).for('update')).length) throw new AppError('NOT_FOUND')
      const targets: Pkg[] = await ruleTargets(tx, scope)
      const draft: RuleLike = { id: null, mode: b.mode, fxSeriesId: b.fxSeriesId, params, approvedBy: null }
      const evald = await evaluatePackages(tx, targets, { ruleOverride: new Map(targets.map((p) => [p.id, draft])) })
      const checks = targets.map((p) => ({ packageId: p.id, label: p.label, evaluation: evald.get(p.id)!.ev as PriceEvaluation }))
      const bad = checks.filter((c) => c.evaluation.error && FORMULA_ERRORS.includes(c.evaluation.error))
      // PRD §13.3: an invalid divisor, zero/negative price or unit mismatch never publishes a price.
      if (bad.length) throw new AppError('PRICING_INVALID', { details: { packages: bad } })
      const low = checks.filter((c) => c.evaluation.error === 'MARGIN_BELOW_FLOOR')
      if (low.length && !b.allowBelowFloor) throw new AppError('MARGIN_FLOOR', { details: { packages: low } })
      const status = low.length ? 'pending_approval' : 'active'
      const [r] = await tx
        .insert(pricingRules)
        .values({ ...scope, version: await nextRuleVersion(tx, scope), mode: b.mode, fxSeriesId: b.fxSeriesId, params, reason: b.reason, expiresAt: b.expiresAt, status, createdBy: me })
        .returning()
      await writeAudit(tx, { ...actor(req), action: status === 'active' ? 'pricing.rule.create' : 'pricing.rule.propose', targetType: 'pricing_rule', targetId: r!.id, metadata: { ...scope, mode: r!.mode, version: r!.version, fxSeriesId: r!.fxSeriesId, params, belowFloor: low.length, expiresAt: b.expiresAt?.toISOString() ?? null } })
      const publication = status === 'active' && targets.length ? await repricePackages(tx, targets.map((p) => p.id), { kind: 'rule', actorUserId: me, ruleId: r!.id, reason: b.reason }) : null
      return { rule: ruleDto(r!), publication: publication ? publicationDto(publication) : null, checks }
    })
  }

  app.put<{ Params: { id: string } }>('/api/admin/pricing/packages/:id/rule', rates, async (req, reply) => reply.status(201).send(await saveRule(req, { packageId: uuidParam(req.params.id) })))
  app.put<{ Params: { id: string } }>('/api/admin/pricing/games/:id/rule', rates, async (req, reply) => reply.status(201).send(await saveRule(req, { gameId: uuidParam(req.params.id) })))

  // Below-floor rules (negative or thin margins) go live only with a second person's logged approval.
  app.post<{ Params: { id: string } }>('/api/admin/pricing/rules/:id/decision', { preHandler: requirePermission('settings') }, async (req) => {
    const id = uuidParam(req.params.id)
    const b = decisionBody.parse(req.body)
    const me = req.session!.user.id
    return app.db.transaction(async (tx) => {
      const [r] = await tx.select().from(pricingRules).where(eq(pricingRules.id, id)).for('update')
      if (!r) throw new AppError('NOT_FOUND')
      if (r.status !== 'pending_approval') throw new AppError('CONFLICT', { details: { reason: 'STATUS', status: r.status } })
      if (r.createdBy === me) throw new AppError('SEPARATION_OF_DUTIES')
      const [d] = await tx
        .update(pricingRules)
        .set({ status: b.decision === 'approved' ? 'active' : 'rejected', approvedBy: me, decidedAt: new Date() })
        .where(eq(pricingRules.id, id))
        .returning()
      await writeAudit(tx, { ...actor(req), action: `pricing.rule.${b.decision}`, targetType: 'pricing_rule', targetId: id, metadata: { packageId: r.packageId, gameId: r.gameId, version: r.version, note: b.note ?? null } })
      let publication = null
      if (b.decision === 'approved') {
        const targets = await ruleTargets(tx, r.packageId ? { packageId: r.packageId } : { gameId: r.gameId! })
        if (targets.length) publication = publicationDto(await repricePackages(tx, targets.map((p) => p.id), { kind: 'rule', actorUserId: me, ruleId: id }))
      }
      return { rule: ruleDto(d!), publication }
    })
  })

  // ---- simulation (no writes) -----------------------------------------------------------------------

  app.post('/api/admin/pricing/simulate', read, async (req) => {
    const b = simulateBody.parse(req.body)
    const params = parseParams(b.mode, b.params) as unknown as Record<string, unknown>
    let pkg: Pkg
    if (b.packageId) {
      const [p] = await app.db.select().from(packages).where(eq(packages.id, b.packageId))
      if (!p) throw new AppError('NOT_FOUND')
      pkg = b.usdCents !== undefined ? { ...p, usdCents: BigInt(b.usdCents) } : p
    } else pkg = { id: '00000000-0000-4000-8000-000000000000', gameId: '00000000-0000-4000-8000-000000000000', usdCents: b.usdCents ? BigInt(b.usdCents) : null } as Pkg
    const draft: RuleLike = { id: null, mode: b.mode, fxSeriesId: b.fxSeriesId, params, approvedBy: null }
    const e = (
      await evaluatePackages(app.db, [pkg], {
        ruleOverride: new Map([[pkg.id, draft]]),
        rateOverride: b.rateIrr && b.fxSeriesId ? { seriesId: b.fxSeriesId, rateIrr: b.rateIrr } : undefined,
      })
    ).get(pkg.id)!
    return { evaluation: e.ev, rate: e.rate ? { versionId: e.rate.versionId, rateIrr: e.rate.rateIrr } : b.rateIrr ? { versionId: null, rateIrr: b.rateIrr } : null }
  })

  await app.register(quoteRoutes)
}
