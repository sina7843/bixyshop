<script setup lang="ts">
// s5-admin-no-access (A15): shown by AdminLayout in place of a page the signed-in colleague has no permission for.
// Static copy lives here (C1): it renders in production too, where fixtures are compiled out; fixtures only
// supply the board's sample role.
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { Button, EmptyState } from '@/ds'
import { useScreenData } from '@/fixtures'
import { asset } from '@/lib/assets'
import { isSupportDesk } from '@bixyshop/shared'
import { can, me, staff, type AdminPermission } from '@/lib/session'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const fx = useScreenData<typeof import('@/fixtures/screens/s5-admin-no-access').default>('s5-admin-no-access')
const route = useRoute()

// Label of the blocked page by route path (same labels as the admin navigation); longest prefix wins.
const pageLabels: [string, string][] = [
  ['/admin/settings/modules', 'ماژول‌ها'],
  ['/admin/settings/limits', 'سقف‌ها و سطح احراز'],
  ['/admin/settings/staff', 'همکاران و دسترسی'],
  ['/admin/customers/import', 'ورود پروفایل‌های قدیمی'],
  ['/admin/content/banners', 'بنرها'],
  ['/admin/content/texts', 'متن‌ها و پیامک‌ها'],
  ['/admin/content/blog', 'بلاگ'],
  ['/admin/verification', 'بررسی احراز'],
  ['/admin/customers', 'مشتریان'],
  ['/admin/discounts', 'تخفیف‌ها'],
  ['/admin/products', 'بازی‌ها و بسته‌ها'],
  ['/admin/tickets', 'تیکت‌ها'],
  ['/admin/wallet', 'کیف پول و تراکنش‌ها'],
  ['/admin/orders', 'سفارش‌ها'],
  ['/admin/rates', 'نرخ و سود'],
  ['/admin/queue', 'صف مشترک'],
  ['/admin', 'داشبورد'],
]
const page = computed(() => pageLabels.find(([p]) => route.path === p || route.path.startsWith(p + '/'))?.[1] ?? 'این صفحه')
const role = computed(() => staff.value?.roleShort ?? fx.value?.roleShort ?? null)
const image = computed(() => fx.value?.image ?? 'States/no-access.png')
const description = computed(
  () => `${role.value ? `نقش شما «${role.value}» است. ` : ''}دسترسی هر نقش را مدیر فروشگاه ${isDesktop.value ? 'در «همکاران و دسترسی» ' : ''}تعیین می‌کند.`,
)

// QA-27: the first page this role works on; `view` (every colleague) closes the list.
const homes: [boolean | AdminPermission, string, string, string][] = [
  ['fulfil', 'layers', 'رفتن به صف مشترک', '/admin/queue'],
  [isSupportDesk(me.value?.roles ?? []), 'chat', 'رفتن به تیکت‌ها', '/admin/tickets'],
  ['verification', 'shield', 'رفتن به بررسی احراز', '/admin/verification'],
  ['finance', 'wallet', 'رفتن به کیف پول و تراکنش‌ها', '/admin/wallet'],
  ['rates', 'dollar', 'رفتن به نرخ و سود', '/admin/rates'],
  ['edit', 'grid', 'رفتن به بازی‌ها و بسته‌ها', '/admin/products'],
]
const home = computed(() => {
  const [, icon, label, to] = homes.find(([p]) => (typeof p === 'boolean' ? p : can(p))) ?? [true, 'receipt', 'رفتن به سفارش‌ها', '/admin/orders']
  return { icon, label, to }
})

const requesting = ref(false)
function requestAccess() {
  // API: POST access request for this page to the store manager (sent with the colleague's name and time)
  notConnected('NoAccessView:requestAccess')
}
</script>

<template>
  <main class="adm-page">
    <h1 class="bx-sr">بدون دسترسی</h1>
    <div class="na">
      <div class="na__state">
        <EmptyState
          :size="isDesktop ? 'lg' : 'md'"
          :image="asset(image)"
          :title="`به «${page}» دسترسی ندارید`"
          :description="description"
        />
      </div>
      <div class="na__actions">
        <Button variant="secondary" :size="isDesktop ? 'md' : 'lg'" :block="!isDesktop" :icon="home.icon" :to="home.to">{{ home.label }}</Button>
        <Button variant="ghost" :block="!isDesktop" icon="send" :loading="requesting" @click="requestAccess">درخواست دسترسی از مدیر</Button>
      </div>
      <span v-if="isDesktop" class="na__note">درخواست شما با نام و زمان برای مدیر فرستاده می‌شود.</span>
    </div>
  </main>
</template>

<style scoped>
.na { display: flex; flex-direction: column; justify-content: center; gap: var(--space-4); min-height: 620px; }
.na__actions { display: contents; }
.na__note { font-size: 12px; color: var(--fg-3); }
@media (min-width: 1200px) {
  .na { flex-grow: 1; align-items: center; min-height: 640px; }
  .na__state { width: 100%; max-width: 520px; }
  .na__actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
}
</style>
