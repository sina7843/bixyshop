// The delivered design images (design-system/assets) are the only images the UI may use. Game images are the
// publishers' official store icons (owner decision 2026-12-13). Everything else is BixyShop's own art. The fixtures
// use them as sample data; real data brings its own image per game (BIXY-02).
//
// G-01: the app never ships the PNG masters. scripts/optimize-images.mjs converts them into src/assets/img
// (AVIF and WebP at 1x and 2x of the largest box, one small PNG fallback). Paths stay the master's path, e.g.
// asset('Banners/game-placeholder.png'), and return the PNG fallback URL; ds/_Picture.vue and imageSet() add the
// AVIF/WebP sources. Production has no fixtures, so it bundles only the folders its own pages use (asset-urls.prod.ts).
import manifest from '@/assets/img/manifest.json'
import raster from '@/lib/asset-urls'

const vector = import.meta.glob<string>('@design/assets/**/*.svg', { eager: true, query: '?url', import: 'default' })

const url: Record<string, string> = {}
for (const [key, u] of Object.entries({ ...raster, ...vector })) url[key.replace(/^.*\/assets\/(img\/)?/, '')] = u

export interface ImageSources { avif: string[]; webp: string[]; widths: number[]; width: number; height: number }
const byUrl = new Map<string, ImageSources>()
for (const [file, m] of Object.entries(manifest as Record<string, { width: number; height: number; widths: number[] }>)) {
  const stem = file.replace(/\.png$/, '')
  const fallback = url[`${stem}-${m.widths[0]}.png`]
  if (!fallback) continue // not bundled in this build
  url[file] = fallback
  const list = (ext: string) => m.widths.map((w) => url[`${stem}-${w}.${ext}`]!)
  byUrl.set(fallback, { avif: list('avif'), webp: list('webp'), ...m })
}

/** An explicit `?fixture=design` (the QA kit and the designer's review links): ds/_Picture.vue loads every image
 * eagerly, because a full-page screenshot never scrolls lazy images below the fold into loading. */
export const designReview: boolean = __DESIGN_TOOLS__ && new URLSearchParams(globalThis.location?.search).get('fixture') === 'design'

/** URL of a design asset by its path under design-system/assets, e.g. asset('Banners/game-placeholder.png'). */
export function asset(path: string): string {
  return url[path] ?? ''
}

/** AVIF/WebP sources for a URL that asset() returned; undefined for any other URL. */
export function sources(src: string | undefined): ImageSources | undefined {
  return src ? byUrl.get(src) : undefined
}

/** `srcset` value: every width of one format. */
export const srcset = (urls: string[], widths: number[]) => urls.map((u, i) => `${u} ${widths[i]}w`).join(', ')

/** CSS background value for an asset() URL: image-set() with AVIF and WebP at 1x and 2x, then the PNG fallback. */
export function imageSet(src: string): string {
  const s = byUrl.get(src)
  if (!s) return `url(${src})`
  const at = (urls: string[], type: string) => urls.map((u, i) => `url(${u}) type("image/${type}") ${i + 1}x`).join(', ')
  return `image-set(${at(s.avif, 'avif')}, ${at(s.webp, 'webp')}, url(${src}) type("image/png") 1x)`
}
