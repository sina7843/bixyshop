// `npm run db:seed:demo -w @bixyshop/api`: fictional demo catalog (BIXY-02, prompt item 4). Every game is
// `is_demo`: browse-only, never listed or purchasable, no supplier, no approval, no publisher art. Idempotent.
import { eq } from 'drizzle-orm'
import { foldSearch } from '@bixyshop/shared'
import { createDb, type Db } from '../db/client'
import { categories, games, orderFields, packages } from '../db/schema'

type Pkg = { label: string; priceToman: number; fulfillmentType: 'code' | 'player_topup' | 'manual'; etaMinutes: number; tag?: 'bestseller' | 'new' }
const DEMO: {
  slug: string
  nameEn: string
  nameFa: string
  unitName: string
  categories: string[]
  platforms: string[]
  regions: string[]
  about: string
  pkgs: Pkg[]
  playerField: boolean
}[] = [
  {
    slug: 'nova-raiders-demo',
    nameEn: 'Nova Raiders (demo)',
    nameFa: 'نوا ریدرز (نمونه)',
    unitName: 'کریستال',
    categories: ['mobile-games', 'game-currency'],
    platforms: ['mobile'],
    regions: ['global'],
    about: 'بازی خیالی برای نمایش فروشگاه. این مورد نمونه است و فروخته نمی‌شود.',
    playerField: true,
    pkgs: [
      { label: '60', priceToman: 95_000, fulfillmentType: 'player_topup', etaMinutes: 30 },
      { label: '325', priceToman: 450_000, fulfillmentType: 'player_topup', etaMinutes: 30, tag: 'bestseller' },
      { label: '660', priceToman: 890_000, fulfillmentType: 'player_topup', etaMinutes: 60 },
    ],
  },
  {
    slug: 'pixel-kingdoms-demo',
    nameEn: 'Pixel Kingdoms (demo)',
    nameFa: 'پیکسل کینگدامز (نمونه)',
    unitName: 'جواهر',
    categories: ['mobile-games', 'game-currency'],
    platforms: ['mobile'],
    regions: ['global'],
    about: 'بازی خیالی برای نمایش فروشگاه. این مورد نمونه است و فروخته نمی‌شود.',
    playerField: true,
    pkgs: [
      { label: '80', priceToman: 120_000, fulfillmentType: 'player_topup', etaMinutes: 45 },
      { label: '500', priceToman: 690_000, fulfillmentType: 'player_topup', etaMinutes: 45, tag: 'new' },
    ],
  },
  {
    slug: 'sky-racers-demo',
    nameEn: 'Sky Racers (demo)',
    nameFa: 'اسکای ریسرز (نمونه)',
    unitName: 'سکه',
    categories: ['pc-games', 'game-currency'],
    platforms: ['pc'],
    regions: ['global'],
    about: 'بازی خیالی برای نمایش فروشگاه. این مورد نمونه است و فروخته نمی‌شود.',
    playerField: true,
    pkgs: [{ label: '1000', priceToman: 300_000, fulfillmentType: 'manual', etaMinutes: 120 }],
  },
  {
    slug: 'demo-gift-card',
    nameEn: 'Demo Gift Card',
    nameFa: 'گیفت‌کارت نمونه',
    unitName: 'دلار',
    categories: ['gift-cards'],
    platforms: ['pc'],
    regions: ['global'],
    about: 'کارت هدیه‌ی خیالی برای نمایش فروشگاه. این مورد نمونه است و فروخته نمی‌شود.',
    playerField: false,
    pkgs: [
      { label: '10', priceToman: 1_100_000, fulfillmentType: 'code', etaMinutes: 5 },
      { label: '25', priceToman: 2_700_000, fulfillmentType: 'code', etaMinutes: 5 },
    ],
  },
]

/** The reference categories of migration 0004 (restored here when a test reset emptied the table). */
const CATEGORIES = [
  { slug: 'mobile-games', titleFa: 'بازی موبایل', sort: 1 },
  { slug: 'pc-games', titleFa: 'بازی کامپیوتر', sort: 2 },
  { slug: 'gift-cards', titleFa: 'گیفت‌کارت', sort: 3 },
  { slug: 'game-currency', titleFa: 'ارز بازی', sort: 4 },
]

export async function seedDemo(db: Db): Promise<number> {
  await db.insert(categories).values(CATEGORIES).onConflictDoNothing()
  let created = 0
  for (const d of DEMO) {
    const [exists] = await db.select({ id: games.id }).from(games).where(eq(games.slug, d.slug))
    if (exists) continue
    await db.transaction(async (tx) => {
      const { pkgs, playerField, ...g } = d
      const [game] = await tx
        .insert(games)
        .values({ ...g, status: 'published', isDemo: true, searchText: foldSearch(`${g.nameFa} ${g.nameEn} ${g.slug}`) })
        .returning()
      await tx.insert(packages).values(
        pkgs.map((p, i) => ({
          gameId: game!.id,
          label: p.label,
          platform: g.platforms[0]!,
          region: 'global',
          fulfillmentType: p.fulfillmentType,
          etaMinutes: p.etaMinutes,
          restrictions: 'نمونه‌ی نمایشی؛ قابل خرید نیست.',
          priceMode: 'fixed' as const,
          priceIrr: BigInt(p.priceToman) * 10n,
          tag: p.tag ?? ('none' as const),
          sort: i,
        })),
      )
      if (playerField)
        await tx.insert(orderFields).values({ gameId: game!.id, key: 'player_id', label: 'آی‌دی بازی', type: 'number', required: true, help: 'عدد زیر نام در پروفایل بازی', minLength: 6, maxLength: 12 })
    })
    created++
  }
  return created
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('cli/seed-demo.ts')) {
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('DATABASE_URL is not set')
    process.exit(2)
  }
  const { db, pool } = createDb(url)
  try {
    console.log(`demo catalog: ${await seedDemo(db)} game(s) added (fictional, browse-only)`)
  } finally {
    await pool.end()
  }
}
