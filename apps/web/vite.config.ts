import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The approved design system (tokens, fonts, component CSS, images) is consumed in place from the
// design handoff, so the app cannot drift from it. If that folder moves, change this one path
// (and the matching "paths" entry in tsconfig.json).
const design = fileURLToPath(new URL('../../bixyshop-design-handoff/bixy-design/design-system', import.meta.url))
const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@design': design,
    },
  },
  define: {
    // Design fixtures and the component gallery exist in dev and staging builds only, never in production.
    __DESIGN_TOOLS__: JSON.stringify(mode !== 'production'),
  },
  server: {
    port: 3100,
    strictPort: true,
    host: true,
    // The design QA kit runs in a Linux container and reaches the dev server through this host name.
    allowedHosts: ['host.docker.internal'],
    fs: { allow: [repoRoot] },
    // Same-origin API in dev, like nginx in compose: cookies stay host-only and SameSite=Lax just works.
    proxy: { '/api': 'http://localhost:4100' },
  },
  preview: { port: 3100, strictPort: true, host: true },
  build: {
    rollupOptions: {
      // Fixture files are pure data. Without this hint a module-level object spread counts as a side
      // effect and keeps that fixture in the production bundle.
      treeshake: { moduleSideEffects: (id) => !id.replaceAll('\\', '/').includes('/src/fixtures/screens/') },
    },
  },
}))
