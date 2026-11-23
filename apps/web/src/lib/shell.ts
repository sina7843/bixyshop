import { onUnmounted, shallowRef, toValue, watchEffect, type MaybeRefOrGetter } from 'vue'
import type { PanelSidebarSection } from '@/ds/PanelSidebar.vue'
import type { TabBarItem } from '@/ds/TabBar.vue'

/** What the surrounding layout (store / account / admin) shows around the current page. */
export interface ShellOptions {
  /** Layout header (store: SiteHeader, admin: mobile top bar). false = the page draws its own header (mobile sub-pages that start with a back button). */
  header: boolean
  /** Store desktop header: label of the active nav link, e.g. 'بازی‌ها'. */
  nav: string | null
  /** Mobile TabBar: active index, -1 = let the layout decide (store: nothing active, admin: from the route), false = hidden. */
  tab: number | false
  /** Mobile TabBar items when a board differs from the layout's own; null = the layout's. */
  tabs: TabBarItem[] | null
  /** SiteFooter (store pages). */
  footer: 'none' | 'desktop' | 'both'
  /** Account-panel chrome (desktop aside, mobile «حساب من» + pill tabs). false for full-screen sub-pages. */
  chrome: boolean
  /** Design-fixture overrides for header data. null = take it from the cart / session (built in later stages). */
  cartCount: number | null
  user: string | null
  /** Admin desktop sidebar override for a board drawn for a specific person (design fixtures only); flush = no gap above/below. */
  panel: { title?: string; user?: string; role?: string; sections?: PanelSidebarSection[]; flush?: boolean } | null
}

export const shellDefaults: ShellOptions = { header: true, nav: null, tab: -1, tabs: null, footer: 'none', chrome: true, cartCount: null, user: null, panel: null }

export const shell = shallowRef<ShellOptions>(shellDefaults)

/** Call once in a page's <script setup>. Pass a getter when an option depends on the breakpoint or the route. */
export function useShell(options: MaybeRefOrGetter<Partial<ShellOptions>>) {
  let mine = shellDefaults
  watchEffect(() => {
    mine = { ...shellDefaults, ...toValue(options) }
    shell.value = mine
  })
  // The next page's setup runs before this hook, so only reset when the shell is still this page's.
  onUnmounted(() => {
    if (shell.value === mine) shell.value = shellDefaults
  })
}
