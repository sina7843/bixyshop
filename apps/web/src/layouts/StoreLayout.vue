<script setup lang="ts">
// Store shell: floating SiteHeader, the page's <main>, SiteFooter, and on mobile the sticky bottom
// (page-provided bar such as BuyBar, teleported into #bx-bottom-slot, above the TabBar).
// Pages steer it with useShell() from '@/lib/shell'.
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import NavSheet, { type NavSheetItem } from '@/components/NavSheet.vue'
import SiteFooter from '@/ds/SiteFooter.vue'
import SiteHeader, { type SiteHeaderLink } from '@/ds/SiteHeader.vue'
import TabBar, { type TabBarItem } from '@/ds/TabBar.vue'
import { asset } from '@/lib/assets'
import { fixturesOn } from '@/fixtures'
import { designSession, loadSession, logout, me } from '@/lib/session'
import { shell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'

const route = useRoute()
const router = useRouter()

const logo = asset('Logos/bixy-fa-horizontal.svg')
const logoDark = asset('Logos/bixy-fa-horizontal-on-dark.svg')

const links: (SiteHeaderLink & { icon: string })[] = [
  { label: 'خانه', to: '/', icon: 'home' },
  { label: 'بازی‌ها', to: '/games', icon: 'grid' },
  { label: 'گیفت‌کارت', to: { path: '/games', query: { category: 'gift-cards' } }, icon: 'gift' },
  { label: 'بلاگ', to: '/blog', icon: 'article' },
  { label: 'تماس با ما', to: '/contact', icon: 'phone' },
]

// The cart store arrives with the checkout stage; until then only the design fixtures fill the count.
const cartCount = computed(() => shell.value.cartCount ?? 0)
// C11: the header user is the real session (/api/auth/me); a page's fixture overrides it only in fixture mode.
const user = computed(() => (fixturesOn && shell.value.user) || (me.value ? 'حساب من' : undefined))
onMounted(() => {
  if (!designSession) void loadSession()
})

// S-01: mobile «منو». `?open=menu` opens it on load so the designer can review it (dev and staging only).
const menuOpen = ref(fixturesOn && route.query.open === 'menu')
const menuSections = computed<{ items: NavSheetItem[] }[]>(() => [
  { items: links.map((l) => ({ icon: l.icon, label: l.label, to: l.to, active: l.label === shell.value.nav })) },
  {
    items: user.value
      ? [
          { icon: 'user', label: 'حساب من', to: '/account', active: route.path.startsWith('/account') },
          { icon: 'logout', label: 'خروج از حساب' },
        ]
      : [{ icon: 'user', label: 'ورود یا ثبت‌نام', to: { path: '/login', query: { next: route.fullPath } }, active: route.name === 'login' }],
  },
])
async function onMenuAction() {
  menuOpen.value = false
  await logout()
  await router.push('/')
}

const tabs = computed<TabBarItem[]>(
  () =>
    shell.value.tabs ?? [
      { icon: 'home', label: 'خانه', to: '/' },
      { icon: 'grid', label: 'بازی‌ها', to: '/games' },
      { icon: 'cart', label: 'سبد', to: '/cart', badge: cartCount.value || undefined },
      { icon: 'receipt', label: 'سفارش‌ها', to: '/account/orders' },
      { icon: 'user', label: 'حساب', to: '/account/profile' },
    ],
)

const showFooter = computed(() => shell.value.footer === 'both' || (shell.value.footer === 'desktop' && isDesktop.value))
</script>

<template>
  <div class="bx-root bx-page store" dir="rtl">
    <SiteHeader
      v-if="shell.header"
      :layout="isDesktop ? 'desktop' : 'mobile'"
      :logo-src="logo"
      :logo-src-dark="logoDark"
      :cart-count="cartCount"
      :links="links"
      :active="shell.nav ?? undefined"
      :user="user"
      home-to="/"
      cart-to="/cart"
      :account-to="user ? '/account/orders' : '/login'"
      @menu="menuOpen = true"
    />
    <NavSheet v-if="menuOpen" title="منو" :sections="menuSections" @close="menuOpen = false" @action="onMenuAction" />
    <RouterView />
    <!-- Board order: on mobile the footer follows the content and the spacer pushes the bottom bar down; on desktop the spacer pushes the footer down. -->
    <SiteFooter v-if="showFooter && !isDesktop" :logo-src="logo" :logo-src-dark="logoDark" support-to="/account/support" />
    <div class="store__grow" />
    <SiteFooter v-if="showFooter && isDesktop" :logo-src="logo" :logo-src-dark="logoDark" support-to="/account/support" />
    <div v-if="!isDesktop" class="store__bottom">
      <div id="bx-bottom-slot" />
      <TabBar v-if="shell.tab !== false" :items="tabs" :active="shell.tab" />
    </div>
  </div>
</template>

<style>
/* Like every design board root: page text uses --font-sans (Ravi); DS components keep "Bixy Num" through their own bx-* rule. */
.store { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; font-family: var(--font-sans); }
/* Spacer pushes the bottom bar / footer down. A centred board whose <main> must fill the height uses flex-grow: 9999 so it wins the free space. */
.store__grow { flex-grow: 1; }
.store__bottom { position: sticky; bottom: 0; z-index: 3; display: flex; flex-direction: column; }
#bx-bottom-slot { display: contents; }
</style>
