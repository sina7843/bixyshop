// Dev server and vitest stand-in for asset-urls.ts (aliased in vite.config.ts). There a file's URL is its path, so
// the keys of a lazy glob are the URLs. The eager `?url` glob would make every full page load fetch one module per
// image (546), which Chromium can refuse with ERR_INSUFFICIENT_RESOURCES (seen in the E2E dev run). The lazy glob's
// imports are never called.
export default Object.fromEntries(Object.keys(import.meta.glob('@/assets/img/**/*.{avif,webp,png}')).map((k) => [k, k]))
