// Supplier batches (actual cost), the code vault, stock levels and holds. Holds are the reservation bookkeeping
// that BIXY-05 checkout uses; dispatch/delivery is BIXY-05. Codes are encrypted and never returned here.
import { hkdfSync, randomUUID } from 'node:crypto'
import { and, asc, count, eq, gt, inArray, lte, sql } from 'drizzle-orm'
import type { z } from 'zod'
import { divDecimal, parseDecimal, type batchCreateBody } from '@bixyshop/shared'
import type { Config } from '../../config'
import type { DbLike } from '../../db/client'
import { inventoryHolds, inventoryUnits, packages, supplierBatches, suppliers } from '../../db/schema'
import { AppError } from '../../core/errors'
import { hmacHex } from '../../core/crypto'
import { encryptSecret } from '../staff/mfa'
import { approvedSupplierOf } from './gate'

/**
 * Vault keys are derived from MFA_ENCRYPTION_KEY with HKDF (separate labels for encryption and the duplicate hash).
 * ponytail: one root secret for TOTP and codes; add a dedicated CODE_VAULT_KEY (and re-encrypt) before codes are real stock.
 */
const derive = (cfg: Config, label: string) =>
  Buffer.from(hkdfSync('sha256', Buffer.from(cfg.MFA_ENCRYPTION_KEY, 'base64'), Buffer.alloc(0), label, 32)).toString('base64')
export const vaultKeys = (cfg: Config) => ({ enc: derive(cfg, 'bixyshop:code-vault:v1'), hash: derive(cfg, 'bixyshop:code-hash:v1') })

export type Batch = typeof supplierBatches.$inferSelect

/** Minor units (cents / rial) → major-unit decimal string ("80.00" USD, "800000" IRR). */
const major = (minor: bigint, currency: 'USD' | 'IRR') => (currency === 'USD' ? divDecimal(minor, 100n, 2) : minor.toString())

export function batchDto(b: Batch & { supplierName?: string }) {
  const total = b.amountPaidMinor + b.feesMinor
  return {
    id: b.id,
    packageId: b.packageId,
    supplierId: b.supplierId,
    supplierName: b.supplierName ?? null,
    currency: b.currency,
    amountPaid: major(b.amountPaidMinor, b.currency),
    fees: major(b.feesMinor, b.currency),
    unitsReceived: b.unitsReceived,
    unitsAvailable: b.unitsAvailable,
    unitsReserved: b.unitsReserved,
    // Actual landed cost per delivered unit in the batch's own currency (PRD §6.4: IRR cost is never × USD rate).
    unitCost: divDecimal(total, BigInt(b.unitsReceived) * (b.currency === 'USD' ? 100n : 1n), 4),
    usdIrrRate: b.usdIrrRate,
    invoiceRef: b.invoiceRef,
    region: b.region,
    purchasedAt: b.purchasedAt.toISOString(),
    expiresAt: b.expiresAt?.toISOString() ?? null,
    createdAt: b.createdAt.toISOString(),
  }
}

const invalid = (path: string, message: string) => new AppError('VALIDATION_FAILED', { details: [{ path, code: 'custom', message }] })
const isUniqueViolation = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } }
  return x?.code === '23505' || x?.cause?.code === '23505'
}

export async function createBatch(db: DbLike, cfg: Config, actorId: string, body: z.output<typeof batchCreateBody>) {
  const [pkg] = await db.select().from(packages).where(eq(packages.id, body.packageId))
  if (!pkg) throw new AppError('NOT_FOUND')
  const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, body.supplierId))
  if (!sup) throw invalid('supplierId', 'unknown supplier')
  if (sup.status !== 'active') throw new AppError('CONFLICT', { details: { reason: 'SUPPLIER_SUSPENDED' } })
  if (body.region !== pkg.region) throw invalid('region', 'batch region must match the package region')

  const scale = body.currency === 'USD' ? 2 : 0
  const paid = parseDecimal(body.amountPaid, scale)
  const fees = parseDecimal(body.fees, scale)
  if (paid === null) throw invalid('amountPaid', body.currency === 'USD' ? 'US dollars with at most 2 decimals' : 'whole rial')
  if (fees === null) throw invalid('fees', body.currency === 'USD' ? 'US dollars with at most 2 decimals' : 'whole rial')
  if (body.currency === 'IRR' && body.usdIrrRate) throw invalid('usdIrrRate', 'an IRR cost has no USD rate')

  const isCode = pkg.fulfillmentType === 'code'
  if (isCode && body.codes?.length !== body.unitsReceived) throw invalid('codes', 'a code package needs exactly unitsReceived codes')
  if (!isCode && body.codes) throw invalid('codes', 'only code packages take codes')

  const keys = vaultKeys(cfg)
  try {
    return await db.transaction(async (tx) => {
      const [b] = await tx
        .insert(supplierBatches)
        .values({
          packageId: pkg.id,
          supplierId: sup.id,
          currency: body.currency,
          amountPaidMinor: paid,
          feesMinor: fees,
          unitsReceived: body.unitsReceived,
          unitsAvailable: body.unitsReceived,
          usdIrrRate: body.usdIrrRate ?? null,
          invoiceRef: body.invoiceRef,
          region: body.region,
          purchasedAt: body.purchasedAt,
          expiresAt: body.expiresAt ?? null,
          createdBy: actorId,
        })
        .returning()
      if (isCode) {
        const rows = body.codes!.map((c) => ({
          packageId: pkg.id,
          batchId: b!.id,
          codeEnc: encryptSecret(keys.enc, pkg.id, c),
          codeHash: hmacHex(keys.hash, `${pkg.id}:${c}`),
        }))
        for (let i = 0; i < rows.length; i += 1000) await tx.insert(inventoryUnits).values(rows.slice(i, i + 1000))
      }
      return { ...b!, supplierName: sup.name }
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError('CONFLICT', { details: { reason: 'DUPLICATE_CODE' } })
    throw e
  }
}

/**
 * Takes `quantity` units off sale (oldest batch first) until released or consumed. Batch rows are locked, so
 * concurrent holds serialise per package and never oversell; the CHECK constraints are the last line.
 * Only batches of the current approved review's supplier are held (the same stock the gate counts).
 */
export async function holdStock(db: DbLike, packageId: string, quantity: number, ttlSeconds = 900, now = new Date()) {
  return db.transaction(async (tx) => {
    const [pkg] = await tx.select({ fulfillmentType: packages.fulfillmentType }).from(packages).where(eq(packages.id, packageId))
    if (!pkg) throw new AppError('NOT_FOUND')
    const batches = await tx
      .select({ id: supplierBatches.id, available: supplierBatches.unitsAvailable })
      .from(supplierBatches)
      .where(
        and(
          eq(supplierBatches.packageId, packageId),
          gt(supplierBatches.unitsAvailable, 0),
          sql`${supplierBatches.supplierId} = ${approvedSupplierOf(packageId)}`,
          sql`(${supplierBatches.expiresAt} is null or ${supplierBatches.expiresAt} > ${now})`,
        ),
      )
      .orderBy(asc(supplierBatches.purchasedAt), asc(supplierBatches.id))
      .for('update')
    if (batches.reduce((s, b) => s + b.available, 0) < quantity) throw new AppError('OUT_OF_STOCK')
    const holdId = randomUUID()
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000)
    let left = quantity
    for (const b of batches) {
      if (!left) break
      const take = Math.min(left, b.available)
      left -= take
      await tx
        .update(supplierBatches)
        .set({ unitsAvailable: sql`${supplierBatches.unitsAvailable} - ${take}`, unitsReserved: sql`${supplierBatches.unitsReserved} + ${take}` })
        .where(eq(supplierBatches.id, b.id))
      await tx.insert(inventoryHolds).values({ holdId, packageId, batchId: b.id, quantity: take, expiresAt })
      if (pkg.fulfillmentType === 'code') {
        const units = await tx.execute(sql`
          update inventory_units set status = 'reserved', hold_id = ${holdId}, updated_at = now()
          where id in (select id from inventory_units where batch_id = ${b.id} and status = 'available' order by created_at, id limit ${take} for update skip locked)
          returning id`)
        if (units.rows.length !== take) throw new Error('code vault out of step with batch counters')
      }
    }
    return { holdId, expiresAt }
  })
}

/** Puts a held quantity back on sale (idempotent: only `held` rows move). */
export async function releaseHold(db: DbLike, holdId: string) {
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(inventoryHolds)
      .set({ status: 'released' })
      .where(and(eq(inventoryHolds.holdId, holdId), eq(inventoryHolds.status, 'held')))
      .returning({ batchId: inventoryHolds.batchId, quantity: inventoryHolds.quantity })
    for (const r of rows) {
      await tx
        .update(supplierBatches)
        .set({ unitsAvailable: sql`${supplierBatches.unitsAvailable} + ${r.quantity}`, unitsReserved: sql`${supplierBatches.unitsReserved} - ${r.quantity}` })
        .where(eq(supplierBatches.id, r.batchId))
    }
    if (rows.length) await tx.update(inventoryUnits).set({ status: 'available', holdId: null, updatedAt: new Date() }).where(and(eq(inventoryUnits.holdId, holdId), eq(inventoryUnits.status, 'reserved')))
  })
}

/** Puts every expired hold back on sale; returns how many holds it released. */
export async function releaseExpiredHolds(db: DbLike, now = new Date()) {
  const rows = await db
    .selectDistinct({ holdId: inventoryHolds.holdId })
    .from(inventoryHolds)
    .where(and(eq(inventoryHolds.status, 'held'), lte(inventoryHolds.expiresAt, now)))
  for (const r of rows) await releaseHold(db, r.holdId)
  return rows.length
}
// ponytail: nothing schedules releaseExpiredHolds yet; BIXY-05 runs it from its checkout sweeper (and before quoting).

/** Manual count correction of a non-code batch; never below zero or above what was received. */
export async function adjustBatch(db: DbLike, batchId: string, delta: number) {
  const [b] = await db
    .select({ fulfillmentType: packages.fulfillmentType })
    .from(supplierBatches)
    .innerJoin(packages, eq(packages.id, supplierBatches.packageId))
    .where(eq(supplierBatches.id, batchId))
  if (!b) throw new AppError('NOT_FOUND')
  // Code stock follows the vault rows: void a code instead.
  if (b.fulfillmentType === 'code') throw new AppError('CONFLICT', { details: { reason: 'CODE_BATCH' } })
  const [row] = await db
    .update(supplierBatches)
    .set({ unitsAvailable: sql`${supplierBatches.unitsAvailable} + ${delta}` })
    .where(
      and(
        eq(supplierBatches.id, batchId),
        sql`${supplierBatches.unitsAvailable} + ${delta} >= 0`,
        sql`${supplierBatches.unitsAvailable} + ${delta} + ${supplierBatches.unitsReserved} <= ${supplierBatches.unitsReceived}`,
      ),
    )
    .returning()
  if (!row) throw new AppError('OUT_OF_STOCK')
  return row
}

/** Takes one available code off sale for good (damaged, duplicate at the supplier, …). */
export async function voidUnit(db: DbLike, unitId: string) {
  return db.transaction(async (tx) => {
    const [ref] = await tx.select({ batchId: inventoryUnits.batchId }).from(inventoryUnits).where(eq(inventoryUnits.id, unitId))
    if (!ref) throw new AppError('NOT_FOUND')
    // Same lock order as holdStock (batch row, then vault rows), so a void never races a hold out of step.
    const [b] = await tx
      .update(supplierBatches)
      .set({ unitsAvailable: sql`${supplierBatches.unitsAvailable} - 1` })
      .where(and(eq(supplierBatches.id, ref.batchId), gt(supplierBatches.unitsAvailable, 0)))
      .returning({ id: supplierBatches.id })
    const [u] = b
      ? await tx
          .update(inventoryUnits)
          .set({ status: 'void', updatedAt: new Date() })
          .where(and(eq(inventoryUnits.id, unitId), eq(inventoryUnits.status, 'available')))
          .returning({ id: inventoryUnits.id, batchId: inventoryUnits.batchId, packageId: inventoryUnits.packageId })
      : []
    if (!u) throw new AppError('CONFLICT') // rolls the batch decrement back
    return u
  })
}

export const UNITS_PAGE = 500
type UnitStatus = (typeof inventoryUnits.$inferSelect)['status']

/** One page of vault rows (never the codes) plus the filtered total and per-status counts of the whole package. */
export async function unitsOf(db: DbLike, packageId: string, q: { batchId?: string; status?: UnitStatus; offset?: number } = {}) {
  const where = and(
    eq(inventoryUnits.packageId, packageId),
    q.batchId ? eq(inventoryUnits.batchId, q.batchId) : undefined,
    q.status ? eq(inventoryUnits.status, q.status) : undefined,
  )
  const [units, [total], byStatus] = await Promise.all([
    db
      .select({ id: inventoryUnits.id, batchId: inventoryUnits.batchId, status: inventoryUnits.status, createdAt: inventoryUnits.createdAt })
      .from(inventoryUnits)
      .where(where)
      .orderBy(asc(inventoryUnits.createdAt), asc(inventoryUnits.id))
      .limit(UNITS_PAGE)
      .offset(q.offset ?? 0),
    db.select({ n: count() }).from(inventoryUnits).where(where),
    db.select({ status: inventoryUnits.status, n: count() }).from(inventoryUnits).where(eq(inventoryUnits.packageId, packageId)).groupBy(inventoryUnits.status),
  ])
  return {
    units: units.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })),
    total: total!.n,
    counts: Object.fromEntries(byStatus.map((r) => [r.status, r.n])) as Partial<Record<UnitStatus, number>>,
  }
}

export const batchesOf = (db: DbLike, packageIds: string[]) =>
  packageIds.length
    ? db
        .select({ b: supplierBatches, supplierName: suppliers.name })
        .from(supplierBatches)
        .innerJoin(suppliers, eq(suppliers.id, supplierBatches.supplierId))
        .where(inArray(supplierBatches.packageId, packageIds))
        .orderBy(asc(supplierBatches.purchasedAt))
    : Promise.resolve([])
