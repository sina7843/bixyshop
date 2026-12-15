// URLs of the converted design images (G-01), keyed by their path under src/assets/img. Dev, test and staging get
// every image: the fixtures use them as sample data. Production builds alias this module to asset-urls.prod.ts
// (vite.config.ts), because Vite emits every file an eager glob matches, even in a dead branch.
export default import.meta.glob<string>('@/assets/img/**/*.{avif,webp,png}', { eager: true, query: '?url', import: 'default' })
