// F-IMG-01: every '<Folder>/<file>.png' path in the screen fixtures names a delivered design asset. asset() returns ''
// for an unknown path without any error, so a typo would silently show the fallback.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const screens = join(__dirname, 'screens')
const assets = join(__dirname, '../../../../bixyshop-design-handoff/bixy-design/design-system/assets')

describe('fixture images (F-IMG-01)', () => {
  it('every image path in fixtures/screens exists under design-system/assets', () => {
    const paths = readdirSync(screens)
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) => [...readFileSync(join(screens, f), 'utf8').matchAll(/'([A-Z][A-Za-z]+\/[\w.-]+\.png)'/g)].map((m) => `${f}: ${m[1]}`))
    expect(paths.length).toBeGreaterThan(40)
    expect(paths.filter((p) => !existsSync(join(assets, p.split(': ')[1]!)))).toEqual([])
  })
})
