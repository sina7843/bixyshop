// S-04: no dead "#" links anywhere in the web app source (a link either goes somewhere or is not a link).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const src = join(__dirname)
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(vue|ts)$/.test(f) && !f.endsWith('.test.ts'))
const dead = /\b(?:href|to)\s*=\s*["']#["']|\b(?:href|to)\s*:\s*["']#?["']|:(?:href|to)="'#'"/

describe('no dead links (S-04)', () => {
  it('finds no href="#", to="#" or empty link targets in src/', () => {
    const hits = files.flatMap((f) =>
      readFileSync(join(src, f), 'utf8')
        .split('\n')
        .map((line, i) => (dead.test(line) ? `${f}:${i + 1}: ${line.trim()}` : null))
        .filter(Boolean),
    )
    expect(files.length).toBeGreaterThan(50)
    expect(hits).toEqual([])
  })
})
