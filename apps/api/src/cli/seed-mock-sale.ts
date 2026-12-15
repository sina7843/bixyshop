// `npm run db:seed:mock-sale -w @bixyshop/api`: ONE fictional game whose packages are sellable under a SIMULATED
// approval, for automated E2E of the mock purchase path only (BIXY-05 prompt item 2: "explicitly isolated,
// simulated approvals for automated development/test fixtures only, never as production permission").
// Refused in production and staging. Every run adds 5 more mock codes / units, so a persistent stack keeps stock.
import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { foldSearch } from '@bixyshop/shared'
import { loadConfig, type Config } from '../config'
import { createDb, type Db } from '../db/client'
import { categories, games, orderFields, packages, policyReviews, suppliers } from '../db/schema'
import { createBatch } from '../modules/catalog/inventory'
import { syncLegacyRule } from '../modules/pricing/service'

/** Synthetic actors of the simulated review (two, so the record keeps separation of duties). Not users. */
const SUBMITTER = '00000000-0000-4000-8000-00000000e2e1'
const APPROVER = '00000000-0000-4000-8000-00000000e2e2'
export const MOCK_SALE_SLUG = 'mock-arcade-test'
const EVIDENCE = 'MOCK-E2E: simulated approval for automated tests, not a production permission'

export async function seedMockSale(db: Db, cfg: Config) {
  if (cfg.NODE_ENV === 'production' || cfg.NODE_ENV === 'staging') throw new Error('seed-mock-sale is refused in production and staging')
  await db.insert(categories).values({ slug: 'game-currency', titleFa: 'ارز بازی', sort: 4 }).onConflictDoNothing()
  let [game] = await db.select().from(games).where(eq(games.slug, MOCK_SALE_SLUG))
  let [sup] = await db.select().from(suppliers).where(eq(suppliers.name, 'تأمین‌کننده‌ی آزمایشی (mock)'))
  if (!sup) [sup] = await db.insert(suppliers).values({ name: 'تأمین‌کننده‌ی آزمایشی (mock)', kind: 'distributor', provenance: EVIDENCE }).returning()
  if (!game) {
    ;[game] = await db
      .insert(games)
      .values({
        slug: MOCK_SALE_SLUG,
        nameEn: 'Mock Arcade (test)',
        nameFa: 'آرکید آزمایشی (تست)',
        unitName: 'سکه',
        categories: ['game-currency'],
        platforms: ['mobile'],
        regions: ['global'],
        about: 'بازی خیالی برای آزمون خودکار خرید با درگاه آزمایشی. هیچ پرداخت یا تحویل واقعی انجام نمی‌شود.',
        status: 'published',
        searchText: foldSearch(`آرکید آزمایشی Mock Arcade ${MOCK_SALE_SLUG}`),
      })
      .returning()
    await db.insert(orderFields).values({ gameId: game!.id, key: 'player_id', label: 'آی‌دی بازی', type: 'number', required: true, minLength: 6, maxLength: 12 })
    for (const p of [
      { label: 'کد ۱۰ سکه', fulfillmentType: 'code' as const, priceIrr: 1_500_000n, etaMinutes: 1 },
      { label: 'شارژ ۶۰ سکه', fulfillmentType: 'player_topup' as const, priceIrr: 900_000n, etaMinutes: 30 },
    ]) {
      await db.transaction(async (tx) => {
        const [pkg] = await tx
          .insert(packages)
          .values({ gameId: game!.id, label: p.label, platform: 'mobile', region: 'global', fulfillmentType: p.fulfillmentType, etaMinutes: p.etaMinutes, restrictions: 'آزمایشی؛ فقط برای آزمون خودکار.', priceMode: 'fixed', priceIrr: p.priceIrr, listed: true })
          .returning()
        await syncLegacyRule(tx, pkg!.id, { userId: SUBMITTER, canPrice: true }, p.priceIrr)
        await tx.insert(policyReviews).values({
          packageId: pkg!.id,
          supplierId: sup!.id,
          publisherTermsRef: EVIDENCE,
          evidenceRef: EVIDENCE,
          supplyPath: 'mock',
          fulfillmentType: p.fulfillmentType,
          regions: ['global'],
          platforms: ['mobile'],
          pspCategoryAccepted: true,
          pspRef: EVIDENCE,
          reviewDueAt: new Date(Date.now() + 365 * 86_400_000),
          status: 'approved',
          submittedBy: SUBMITTER,
          decidedBy: APPROVER,
          decidedAt: new Date(),
          decisionNote: EVIDENCE,
        })
      })
    }
  }
  const pkgs = await db.select().from(packages).where(eq(packages.gameId, game!.id))
  for (const p of pkgs) {
    const code = p.fulfillmentType === 'code'
    await createBatch(db, cfg, SUBMITTER, {
      packageId: p.id,
      supplierId: sup!.id,
      currency: 'IRR',
      amountPaid: '500000',
      fees: '0',
      unitsReceived: 5,
      invoiceRef: 'MOCK-E2E',
      region: 'global',
      purchasedAt: new Date(),
      ...(code ? { codes: Array.from({ length: 5 }, () => `MOCK-${randomBytes(6).toString('hex').toUpperCase()}`) } : {}),
    } as Parameters<typeof createBatch>[3])
  }
  return pkgs.length
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('cli/seed-mock-sale.ts')) {
  let cfg: Config
  try {
    cfg = loadConfig()
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exit(2)
  }
  const { db, pool } = createDb(cfg.DATABASE_URL)
  try {
    console.log(`mock sale: ${await seedMockSale(db, cfg)} package(s) stocked (simulated approval, tests only)`)
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}
