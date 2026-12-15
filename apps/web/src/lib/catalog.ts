// Store catalog on the client: today the sample fixture, from BIXY-02 the catalog API (server search then
// replaces matchGames, see docs/stage-notes/BIXY-02.md).
import { useScreenData } from '@/fixtures'

export interface CatalogGame { slug: string; name: string; faName: string; meta: string; categories: string[]; cover?: string }
export interface Catalog { categories: { slug: string; title: string }[]; games: CatalogGame[] }

export const useCatalog = () => useScreenData<Catalog>('store-catalog')

/** Folds Arabic ي/ى/ك to Persian ی/ک, case, spaces and ZWNJ, so «پابجي» finds «پابجی موبایل». */
export const foldSearch = (s: string) =>
  s.normalize('NFKC').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\s‌‍-]+/g, '')

/** Games whose Latin name, Persian name or slug contains the query. */
export function matchGames(games: CatalogGame[], query: string): CatalogGame[] {
  const q = foldSearch(query)
  return q ? games.filter((g) => [g.name, g.faName, g.slug].some((v) => foldSearch(v).includes(q))) : []
}
