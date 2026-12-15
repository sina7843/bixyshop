// G-01: every PNG master has its converted files (re-run scripts/optimize-images.mjs after a design delivery), the
// files stay inside the weight budgets, and asset() hands out the small fallback with its AVIF/WebP sources.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import manifest from '@/assets/img/manifest.json'
import { asset, imageSet, sources } from './assets'

const masters = join(__dirname, '../../../../bixyshop-design-handoff/bixy-design/design-system/assets')
const out = join(__dirname, '../assets/img')
const kB = (f: string) => statSync(join(out, f)).size / 1024

describe('converted design images (G-01)', () => {
  it('covers every PNG master', () => {
    const pngs = readdirSync(masters, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.png'))
    expect(Object.keys(manifest).sort()).toEqual(pngs.sort())
  })

  it('keeps icons under 30 kB and banners under 200 kB in every format', () => {
    const files = readdirSync(out, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => /\.(avif|webp|png)$/.test(f))
    expect(files.filter((f) => /^(Games|Icons|Currency)\//.test(f) && kB(f) > 30)).toEqual([])
    expect(files.filter((f) => kB(f) > 200)).toEqual([])
  })

  it('asset() returns the fallback PNG, with AVIF/WebP sources and an image-set()', () => {
    const src = asset('Games/pubg-mobile-store-icon.png')
    expect(src).toMatch(/pubg-mobile-store-icon-208\.png/)
    expect(sources(src)).toMatchObject({ widths: [208, 352], width: 1024, height: 1024 })
    expect(imageSet(src)).toMatch(/^image-set\(url\(.+-208\.avif\) type\("image\/avif"\) 1x, url\(.+-352\.avif\) type\("image\/avif"\) 2x, /)
    expect(asset('Logos/bixy-fa-horizontal.svg')).toMatch(/\.svg$/)
    expect(asset('Games/no-such-game.png')).toBe('')
    expect(imageSet('/x.png')).toBe('url(/x.png)')
  })
})
