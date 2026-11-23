// The delivered design images (design-system/assets). These are the only images the UI may use:
// no official game logos or currency icons (copyright decision of the design handoff).
// ponytail: eager URL glob emits every delivered asset into the build; switch to per-file imports if bundle size matters.
const files = import.meta.glob('@design/assets/**/*.{png,svg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const byPath: Record<string, string> = {}
for (const [key, url] of Object.entries(files)) byPath[key.split('/assets/').pop()!] = url

/** URL of a design asset by its path under design-system/assets, e.g. asset('Banners/game-placeholder.png'). */
export function asset(path: string): string {
  return byPath[path] ?? ''
}
