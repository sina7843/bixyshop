// Store catalog: the catalog API (BIXY-02), or the sample fixture under ?fixture=design (search S-02, directory S-03).
import { foldSearch, GATE_REASON_FA, type Category, type GamesPage, type GateReason, type PublicGame } from '@bixyshop/shared'
import { useScreen } from '@/fixtures'
import { api } from '@/lib/api'

export { foldSearch }

export interface CatalogGame { slug: string; name: string; faName: string; meta: string; categories: string[]; cover?: string }
export interface Catalog { categories: { slug: string; title: string }[]; games: CatalogGame[] }

export const toCatalogGame = (g: PublicGame): CatalogGame => ({
  slug: g.slug,
  name: g.nameEn,
  faName: g.nameFa,
  meta: g.unitName,
  categories: g.categories,
  cover: g.image ?? undefined,
})

export type CategoryWithCount = Category & { gameCount: number }
export const loadCategories = () => api<{ categories: CategoryWithCount[] }>('/api/categories').then((r) => r.categories)

// ponytail: the directory shows the first 48 published games (the API's page cap); add «بیشتر» paging past that.
export async function loadCatalog(): Promise<Catalog> {
  const [categories, page] = await Promise.all([loadCategories(), api<GamesPage>('/api/games?pageSize=48')])
  return { categories: categories.map((c) => ({ slug: c.slug, title: c.titleFa })), games: page.games.map(toCatalogGame) }
}

export const useCatalog = () => useScreen<Catalog>('store-catalog', { load: loadCatalog, isEmpty: (c) => !c.games.length })

/** Server search (same folding as matchGames). */
export const searchGames = (q: string) =>
  api<GamesPage>(`/api/games?pageSize=12&q=${encodeURIComponent(q)}`).then((r) => r.games.map(toCatalogGame))

/** Games whose Latin name, Persian name or slug contains the query (sample catalog only). */
export function matchGames(games: CatalogGame[], query: string): CatalogGame[] {
  const q = foldSearch(query)
  return q ? games.filter((g) => [g.name, g.faName, g.slug].some((v) => foldSearch(v).includes(q))) : []
}

/** IRR integer string → whole toman number for the DS price components; null when not a whole toman. */
export function irrToToman(irr: string | null | undefined): number | null {
  if (!irr || !/^\d+$/.test(irr)) return null
  const v = BigInt(irr)
  return v % 10n === 0n && v / 10n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v / 10n) : null
}

/** Customer-facing label of why a package can't be bought (PackagePicker's disabled label). */
export function unavailableLabel(reasons: GateReason[]): string {
  if (reasons.includes('DEMO')) return 'فقط نمایشی'
  if (reasons.includes('OUT_OF_STOCK') || reasons.includes('SALE_OFF')) return GATE_REASON_FA.OUT_OF_STOCK
  if (reasons.includes('NO_PRICE')) return 'بدون قیمت'
  return 'فروش بسته است'
}

/** «حدود ۳۰ دقیقه» / «حدود ۲ ساعت» / «حدود ۱ روز». */
export function etaFa(minutes: number): string {
  const fa = (n: number) => n.toLocaleString('fa-IR')
  if (minutes < 1) return 'فوری'
  if (minutes < 60) return `حدود ${fa(minutes)} دقیقه`
  if (minutes < 60 * 24) return `حدود ${fa(Math.round(minutes / 60))} ساعت`
  return `حدود ${fa(Math.round(minutes / 1440))} روز`
}
