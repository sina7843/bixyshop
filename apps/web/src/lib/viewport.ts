import { readonly, ref } from 'vue'

// Breakpoints of the design tokens: --bp-tablet 768px, --bp-desktop 1200px.
function media(query: string) {
  const mq = window.matchMedia(query)
  const matches = ref(mq.matches)
  mq.addEventListener('change', (e) => (matches.value = e.matches))
  return readonly(matches)
}

/** ≥ 1200px: full header with menu, panel sidebars, desktop boards. */
export const isDesktop = media('(min-width: 1200px)')
/** ≥ 768px: two-column game page, cart summary beside the rows. */
export const isTablet = media('(min-width: 768px)')
