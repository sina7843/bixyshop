<script setup lang="ts">
// Shared admin / colleague panel shell: desktop PanelSidebar, mobile top bar + TabBar.
// A page whose permission the signed-in colleague lacks is replaced by the no-access state
// (UI gating only: the server rejects unpermitted actions). The page renders its own <main class="adm-page">.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import NavSheet, { type NavSheetItem } from '@/components/NavSheet.vue'
import SampleNotice from '@/components/SampleNotice.vue'
import { fixturesOn } from '@/fixtures'
import IconButton from '@/ds/IconButton.vue'
import PanelSidebar, { type PanelSidebarSection } from '@/ds/PanelSidebar.vue'
import TabBar, { type TabBarItem } from '@/ds/TabBar.vue'
import { asset } from '@/lib/assets'
import type { CustomerAction } from '@bixyshop/shared'
import { adminBadges, can, canCustomer, designSession, loadAdminBadges, logout, staff, type AdminPermission } from '@/lib/session'
import { shell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import NoAccessView from '@/pages/admin/NoAccessView.vue'
import { notConnected } from '@/lib/toast'

const route = useRoute()
const router = useRouter()
const logo = asset('Logos/bixy-fa-horizontal.svg')
const logoDark = asset('Logos/bixy-fa-horizontal-on-dark.svg')
const symbol = asset('Logos/bixy-symbol-orange.svg')

/** `customer`: a customer-data page, gated by the shared canOnCustomer (F-11) instead of `permission`. */
type NavItem = { icon: string; label: string; to: string; badge?: 'queue' | 'verification' | 'tickets' } & ({ permission: AdminPermission } | { customer: CustomerAction })
const nav: { title?: string; items: NavItem[] }[] = [
  { items: [{ icon: 'home', label: 'داشبورد', to: '/admin', permission: 'view' }] },
  {
    title: 'سفارش‌ها',
    items: [
      { icon: 'receipt', label: 'سفارش‌ها', to: '/admin/orders', permission: 'view' },
      { icon: 'layers', label: 'صف مشترک', to: '/admin/queue', permission: 'fulfil', badge: 'queue' },
    ],
  },
  {
    title: 'فروشگاه',
    items: [
      { icon: 'grid', label: 'بازی‌ها و بسته‌ها', to: '/admin/products', permission: 'edit' },
      { icon: 'dollar', label: 'نرخ و سود', to: '/admin/rates', permission: 'rates' },
      { icon: 'percent', label: 'تخفیف‌ها', to: '/admin/discounts', permission: 'rates' },
    ],
  },
  {
    title: 'مشتریان',
    items: [
      { icon: 'users', label: 'مشتریان', to: '/admin/customers', customer: 'view' },
      { icon: 'shield', label: 'بررسی احراز', to: '/admin/verification', permission: 'verification', badge: 'verification' },
      { icon: 'wallet', label: 'کیف پول و تراکنش‌ها', to: '/admin/wallet', permission: 'finance' },
      { icon: 'upload', label: 'ورود پروفایل قدیمی', to: '/admin/customers/import', permission: 'settings' },
    ],
  },
  {
    title: 'پشتیبانی و محتوا',
    items: [
      { icon: 'chat', label: 'تیکت‌ها', to: '/admin/tickets', permission: 'view', badge: 'tickets' },
      { icon: 'image', label: 'بنرها و صفحه اصلی', to: '/admin/content/banners', permission: 'content' },
      { icon: 'file', label: 'متن‌ها و پیامک‌ها', to: '/admin/content/texts', permission: 'content' },
      // Only the article editor is designed (A14); the list of articles is not in the handoff yet.
      { icon: 'article', label: 'بلاگ', to: '/admin/content/blog', permission: 'content' },
    ],
  },
  {
    title: 'تنظیمات',
    items: [
      { icon: 'lock', label: 'سقف‌ها و سطح احراز', to: '/admin/settings/limits', permission: 'settings' },
      { icon: 'settings', label: 'همکاران و دسترسی', to: '/admin/settings/staff', permission: 'settings' },
      { icon: 'gift', label: 'ماژول‌ها', to: '/admin/settings/modules', permission: 'settings' },
    ],
  },
]

// The longest nav target that prefixes the current path is the active item (/admin itself only matches exactly).
const activeTo = computed(() => {
  const hits = nav.flatMap((s) => s.items).filter((i) => (i.to === '/admin' ? route.path === '/admin' : route.path === i.to || route.path.startsWith(i.to + '/') || (i.to.startsWith('/admin/content/blog') && route.path.startsWith('/admin/content/blog'))))
  return hits.sort((a, b) => b.to.length - a.to.length)[0]?.to
})

// Colleague panel (anyone without the 'settings' permission): the compact navigation of the colleague boards.
const colleagueNav: { title?: string; items: NavItem[] }[] = [
  {
    title: 'سفارش‌ها',
    items: [
      { icon: 'layers', label: 'صف مشترک', to: '/admin/queue', permission: 'fulfil', badge: 'queue' },
      { icon: 'receipt', label: 'سفارش‌ها', to: '/admin/orders', permission: 'view' },
    ],
  },
  {
    title: 'فروشگاه',
    items: [
      { icon: 'grid', label: 'بازی‌ها و بسته‌ها', to: '/admin/products', permission: 'edit' },
      { icon: 'dollar', label: 'نرخ و سود', to: '/admin/rates', permission: 'rates' },
      { icon: 'percent', label: 'تخفیف‌ها', to: '/admin/discounts', permission: 'rates' },
    ],
  },
  {
    title: 'مشتریان',
    items: [
      { icon: 'users', label: 'مشتریان', to: '/admin/customers', customer: 'view' },
      { icon: 'shield', label: 'بررسی احراز', to: '/admin/verification', permission: 'verification', badge: 'verification' },
    ],
  },
  { title: 'پشتیبانی', items: [{ icon: 'chat', label: 'تیکت‌ها', to: '/admin/tickets', permission: 'view', badge: 'tickets' }] },
]

const sections = computed<PanelSidebarSection[]>(() =>
  (can('settings') ? nav : colleagueNav).map((s) => ({
    title: s.title,
    items: s.items.map((i) => ({ icon: i.icon, label: i.label, to: i.to, badge: (i.badge && adminBadges[i.badge]) || undefined, active: i.to === activeTo.value, locked: 'customer' in i ? !canCustomer(i.customer) : !can(i.permission) })),
  })),
)

const denied = computed(() => (route.meta.customer ? !canCustomer(route.meta.customer) : !can(route.meta.permission)))

const tabs = computed<TabBarItem[]>(
  () =>
    shell.value.tabs ?? [
      { icon: 'home', label: 'داشبورد', to: '/admin' },
      { icon: 'receipt', label: 'سفارش‌ها', to: '/admin/orders' },
      // QA-27: only for those who may open it.
      ...(can('fulfil') ? [{ icon: 'layers', label: 'صف', to: '/admin/queue', badge: adminBadges.queue || undefined }] : []),
      { icon: 'chat', label: 'تیکت‌ها', to: '/admin/tickets', badge: adminBadges.tickets || undefined },
      // No destination: a button that opens the «بیشتر» sheet (S-05).
      { icon: 'menu', label: 'بیشتر' },
    ],
)

// S-05: «بیشتر» lists every permitted sidebar section the tab bar lacks, then «خروج» (S-06). `?open=more` for review.
const moreOpen = ref(fixturesOn && route.query.open === 'more')
const moreSections = computed<{ title?: string; items: NavSheetItem[] }[]>(() => {
  const inTabs = new Set(tabs.value.map((t) => t.to).filter(Boolean))
  return [
    ...sections.value
      .map((s) => ({ title: s.title, items: s.items.filter((i) => !i.locked && !inTabs.has(i.to as string)).map((i) => ({ icon: i.icon, label: i.label, to: i.to, active: i.active, badge: i.badge })) }))
      .filter((s) => s.items.length),
    { items: [{ icon: 'logout', label: 'خروج' }] },
  ]
})
const onTabPress = (n: number) => {
  const t = tabs.value[n]
  if (t && !t.to && !t.href) moreOpen.value = true
}

// QA-23: fresh counts on every page change.
watch(() => route.path, () => void loadAdminBadges(), { immediate: true })
// Real alerts are listed on the dashboard; the boards draw no alerts page.
const openAlerts = () => (designSession ? notConnected('AdminLayout:اعلان‌ها') : void router.push('/admin'))

// S-06: POST /api/auth/logout (CSRF header from the session), then the login page.
async function signOut() {
  moreOpen.value = false
  await logout()
  await router.push({ name: 'login' })
}
// The tab whose page is open; everything else belongs to the last tab, «بیشتر».
const tabFromRoute = computed(() => {
  const hit = denied.value ? -1 : tabs.value.findIndex((t) => typeof t.to === 'string' && (t.to === '/admin' ? route.path === '/admin' : route.path.startsWith(t.to)))
  return hit < 0 ? tabs.value.length - 1 : hit
})
const activeTab = computed(() => (typeof shell.value.tab === 'number' && shell.value.tab >= 0 && !denied.value ? shell.value.tab : tabFromRoute.value))
</script>

<template>
  <div class="bx-root bx-page adm" dir="rtl">
    <div v-if="isDesktop" :class="['adm__side', { 'adm__side--flush': shell.panel?.flush }]">
      <PanelSidebar
        :logo-src="logo"
        :logo-src-dark="logoDark"
        :title="shell.panel?.title ?? staff?.panelTitle"
        :user="shell.panel?.user ?? staff?.name"
        :role="shell.panel?.role ?? staff?.role"
        :phone="shell.panel ? undefined : staff?.phone"
        :sections="shell.panel?.sections ?? sections"
        class="adm__sidebar"
        @logout="signOut"
      />
    </div>
    <header v-else-if="shell.header || denied" class="adm__top">
      <img :src="symbol" alt="بیکسی‌شاپ" class="adm__symbol" />
      <div class="adm__who">
        <b>{{ staff?.panelTitle ?? 'پنل مدیریت' }}</b>
        <span v-if="staff">{{ staff.name }}، {{ staff.roleShort }}</span>
      </div>
      <IconButton @click="notConnected('AdminLayout:جست‌وجو')" icon="search" label="جست‌وجو" variant="ghost" />
      <IconButton @click="openAlerts" icon="bell" label="اعلان‌ها" :badge="adminBadges.notifications || undefined" />
    </header>
    <SampleNotice class="adm__sample" />
    <NoAccessView v-if="denied" />
    <RouterView v-else />
    <template v-if="!isDesktop">
      <div class="adm__grow" />
      <div v-if="shell.tab !== false || denied" class="adm__bottom">
        <div id="bx-bottom-slot" />
        <TabBar :items="tabs" :active="activeTab" @press="onTabPress" />
      </div>
      <NavSheet v-if="moreOpen" title="بیشتر" :sections="moreSections" @close="moreOpen = false" @action="signOut" />
    </template>
  </div>
</template>

<style>
/* Like every design board root: page text uses --font-sans (Ravi); DS components keep "Bixy Num" through their own bx-* rule. */
.adm { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; font-family: var(--font-sans); }
.adm__top { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 10px; height: 60px; padding: 0 var(--space-4); background: var(--surface); border-bottom: 1px solid var(--line); }
.adm__symbol { width: 30px; height: 30px; flex: none; }
.adm__who { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
.adm__who b { font-size: 14px; line-height: 22px; font-weight: 900; }
.adm__who span { font-size: 11.5px; line-height: 18px; color: var(--fg-3); }
.adm__grow { flex-grow: 1; }
.adm__bottom { position: sticky; bottom: 0; z-index: 3; display: flex; flex-direction: column; }
/* Page <main> of every admin screen. */
.adm-page { display: flex; flex-direction: column; gap: 14px; padding: 14px var(--space-4) 28px; min-width: 0; }

@media (min-width: 1200px) {
  .adm { flex-direction: row; flex-wrap: wrap; align-items: stretch; }
  .adm__side { flex: 0 0 var(--sidebar-w); display: flex; flex-direction: column; padding: var(--space-3) 0; }
  .adm__side--flush { padding: 0; }
  .adm__sidebar { flex-grow: 1; }
  .adm__sample { order: -1; flex-basis: 100%; }
  .adm-page { flex: 999 1 560px; box-sizing: border-box; padding: var(--space-6) 28px var(--space-12); gap: var(--space-4); }
}
</style>
