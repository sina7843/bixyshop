// The listing/sale gate of a package (PRD §13.14, §18.4; IMPLEMENTATION_DECISIONS "checkout gate CLOSED by default").
// Computed on every read from the current approved review, so an expired or revoked review closes sale at once.
// Approving a review supersedes (revokes) the older approved ones, so a revoke never brings old evidence back.
import { and, desc, eq, inArray, sql, type SQLWrapper } from 'drizzle-orm'
import { COMPLIANCE_REASONS, type Availability, type FulfillmentType, type GateReason } from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { fxSeries, orderFields, policyReviews, supplierBatches, suppliers } from '../../db/schema'

export interface GateReview {
  id: string
  supplierId: string
  fulfillmentType: FulfillmentType
  regions: string[]
  platforms: string[]
  pspCategoryAccepted: boolean
  reviewDueAt: Date
  supplierStatus: 'active' | 'suspended'
}

export interface GateInput {
  game: { status: string; isDemo: boolean }
  pkg: { id: string; fulfillmentType: FulfillmentType; region: string; platform: string; listed: boolean; available: boolean; priceIrr: bigint | null }
  review: GateReview | null
  hasPlayerField: boolean
  /** The rate this price depends on is stale and its dollar pauses sale (PRD §6.2, D2). */
  pricePaused?: boolean
  stock: number
  checkoutOpen: boolean
  now: Date
}

export function gateReasons(i: GateInput): GateReason[] {
  const r: GateReason[] = []
  if (i.game.isDemo) r.push('DEMO')
  const rv = i.review
  if (!rv) r.push('NO_APPROVAL')
  else {
    if (rv.reviewDueAt <= i.now) r.push('APPROVAL_EXPIRED')
    if (rv.fulfillmentType !== i.pkg.fulfillmentType) r.push('METHOD_NOT_APPROVED')
    if (!rv.regions.includes(i.pkg.region)) r.push('REGION_NOT_APPROVED')
    if (!rv.platforms.includes(i.pkg.platform)) r.push('PLATFORM_NOT_APPROVED')
    if (!rv.pspCategoryAccepted) r.push('PSP_NOT_ACCEPTED')
    if (rv.supplierStatus !== 'active') r.push('SUPPLIER_SUSPENDED')
  }
  if (i.pkg.fulfillmentType === 'player_topup' && !i.hasPlayerField) r.push('NO_PLAYER_FIELD')
  if (i.game.status !== 'published') r.push('GAME_NOT_PUBLISHED')
  if (!i.pkg.listed) r.push('NOT_LISTED')
  if (!i.pkg.available) r.push('SALE_OFF')
  if (i.pkg.priceIrr == null) r.push('NO_PRICE')
  else if (i.pricePaused) r.push('PRICE_PAUSED')
  if (i.stock <= 0) r.push('OUT_OF_STOCK')
  if (!i.checkoutOpen) r.push('CHECKOUT_CLOSED')
  return r
}

export const complianceOf = (reasons: GateReason[]) => reasons.filter((x) => COMPLIANCE_REASONS.includes(x))

export const availabilityOf = (stock: number, lowAt: number): Availability => (stock <= 0 ? 'out_of_stock' : stock <= lowAt ? 'low' : 'in_stock')

/**
 * Supplier of the package's current approved review. Only that supplier's batches are sellable stock: the approval
 * binds one supplier and supply path (PRD §18.4), so units from another (unreviewed) supplier never make it purchasable.
 */
export const approvedSupplierOf = (packageId: SQLWrapper | string) =>
  sql`(select pr.supplier_id from publisher_policy_reviews pr where pr.package_id = ${packageId} and pr.status = 'approved' order by pr.decided_at desc limit 1)`

/** Current approved review (with its supplier's status), sellable stock and field facts per package. */
export async function loadGateFacts(db: DbLike, pkgs: { id: string; gameId: string; fxSeriesId?: string | null }[]) {
  const ids = pkgs.map((p) => p.id)
  const gameIds = [...new Set(pkgs.map((p) => p.gameId))]
  const seriesIds = [...new Set(pkgs.map((p) => p.fxSeriesId).filter((x): x is string => !!x))]
  const reviews = new Map<string, GateReview>()
  const stock = new Map<string, number>()
  const fields = new Map<string, (typeof orderFields.$inferSelect)[]>()
  const pausedSeries = new Set<string>()
  if (!ids.length) return { reviews, stock, fields, pausedSeries }
  const [rv, st, fl, ps] = await Promise.all([
    db
      .selectDistinctOn([policyReviews.packageId], {
        packageId: policyReviews.packageId,
        id: policyReviews.id,
        supplierId: policyReviews.supplierId,
        fulfillmentType: policyReviews.fulfillmentType,
        regions: policyReviews.regions,
        platforms: policyReviews.platforms,
        pspCategoryAccepted: policyReviews.pspCategoryAccepted,
        reviewDueAt: policyReviews.reviewDueAt,
        supplierStatus: suppliers.status,
      })
      .from(policyReviews)
      .innerJoin(suppliers, eq(suppliers.id, policyReviews.supplierId))
      .where(and(inArray(policyReviews.packageId, ids), eq(policyReviews.status, 'approved')))
      .orderBy(policyReviews.packageId, desc(policyReviews.decidedAt)),
    // One aggregate statement: a consistent snapshot even while holds and adjustments run.
    db
      .select({ packageId: supplierBatches.packageId, n: sql<number>`coalesce(sum(${supplierBatches.unitsAvailable}), 0)::int` })
      .from(supplierBatches)
      .where(
        and(
          inArray(supplierBatches.packageId, ids),
          sql`${supplierBatches.supplierId} = ${approvedSupplierOf(supplierBatches.packageId)}`,
          sql`(${supplierBatches.expiresAt} is null or ${supplierBatches.expiresAt} > now())`,
        ),
      )
      .groupBy(supplierBatches.packageId),
    db.select().from(orderFields).where(inArray(orderFields.gameId, gameIds)).orderBy(orderFields.sort, orderFields.key),
    // Dollars that pause their packages while stale (no published rate within stale_after_hours).
    seriesIds.length
      ? db
          .select({ id: fxSeries.id })
          .from(fxSeries)
          .where(
            and(
              inArray(fxSeries.id, seriesIds),
              eq(fxSeries.pauseWhenStale, true),
              sql`coalesce((select max(v.published_at) from fx_rate_versions v where v.series_id = ${fxSeries.id} and v.status = 'published'), '-infinity'::timestamptz) < now() - make_interval(hours => ${fxSeries.staleAfterHours})`,
            ),
          )
      : Promise.resolve([]),
  ])
  for (const r of rv) reviews.set(r.packageId, r)
  for (const s of st) stock.set(s.packageId, s.n)
  for (const f of fl) fields.set(f.gameId, [...(fields.get(f.gameId) ?? []), f])
  for (const x of ps) pausedSeries.add(x.id)
  return { reviews, stock, fields, pausedSeries }
}

/** A required player identifier applies to the package (player-ID top-ups need one). */
export const hasPlayerField = (gameFields: { required: boolean; packageIds: string[] | null }[], pkgId: string) =>
  gameFields.some((f) => f.required && (!f.packageIds || f.packageIds.includes(pkgId)))
