// G-01: converts the designer's PNG masters into the small files the web app ships. Run it again after the
// designer delivers or changes an image: node scripts/optimize-images.mjs
// - Reads bixyshop-design-handoff/.../design-system/assets/**/*.png and never changes them.
// - Writes apps/web/src/assets/img/<Folder>/<name>-<width>.{avif,webp} for each width of its rule, one PNG
//   fallback at the first width, and manifest.json (source size and widths per file, for width/height and srcset).
// - Width rule: the first width covers the largest box the image is shown in (1x), the second is 2x, capped at the
//   master's own width. Boxes were measured on every QA route at 360 and 1280 px (G-01, 2026-12-15).
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const src = path.join(root, 'bixyshop-design-handoff/bixy-design/design-system/assets')
const out = path.join(root, 'apps/web/src/assets/img')

const rules = [
  [/^Banners\/hero-.*-desktop/, [1280, 1920]], // home hero, up to 1248 px wide
  [/^Banners\/hero-.*-mobile-2x1/, [800, 1200]], // mobile hero, up to 740 px wide below 768 px
  [/^Banners\//, [400, 800]], // game-placeholder, cover-cropped into squares up to 120 px and the game header
  [/^Articles\/.*-wide/, [800, 960]], // article cards up to 735 px (mobile, gallery) and the article page at 760 px
  [/^Articles\//, [160, 320]], // square article thumbnails, 96 to 132 px
  [/^Games\//, [208, 352]], // store icons: game header 104 px (task: 208), game cards up to 176 px
  [/^Icons\//, [88, 176]], // category and feature icons, 56 to 88 px
  [/^Currency\//, [40, 80]], // package images, 34 px box in the admin
  [/^States\//, [240, 480]], // state illustrations, 88 to 240 px
]

const files = readdirSync(src, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.png')).sort()
const manifest = {}
for (const file of files) {
  const rule = rules.find(([re]) => re.test(file))
  if (!rule) throw new Error(`no width rule for ${file}`)
  const input = sharp(path.join(src, file))
  const { width, height } = await input.metadata()
  const widths = [...new Set(rule[1].map((w) => Math.min(w, width)))]
  const base = path.join(out, file.replace(/\.png$/, ''))
  mkdirSync(path.dirname(base), { recursive: true })
  for (const w of widths) {
    const img = input.clone().resize({ width: w })
    await img.clone().avif({ quality: 55, effort: 5 }).toFile(`${base}-${w}.avif`)
    await img.clone().webp({ quality: 78, effort: 5 }).toFile(`${base}-${w}.webp`)
  }
  await input.clone().resize({ width: widths[0] }).png({ palette: true, quality: 80, effort: 8 }).toFile(`${base}-${widths[0]}.png`)
  manifest[file] = { width, height, widths }
}
writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n')
console.log(`${files.length} images -> ${path.relative(root, out)}`)
