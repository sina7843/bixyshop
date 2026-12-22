<script setup lang="ts">
// Customer panel chrome inside the store shell: desktop aside (account, navigation, sign-out),
// mobile «حساب من» heading with pill tabs. The page renders its own <main class="acct-page">.
// A full-screen sub-page (mobile chat) switches the chrome off with useShell({ chrome: false }).
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BxLink from '@/ds/_Link.vue'
import Button from '@/ds/Button.vue'
import Icon from '@/ds/Icon.vue'
import Tabs from '@/ds/Tabs.vue'
import VerificationChip from '@/ds/VerificationChip.vue'
import { customer, designSession, loadVerification, logout } from '@/lib/session'
import { shell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'

const route = useRoute()
const router = useRouter()

const nav = [
  { icon: 'receipt', label: 'سفارش‌ها', short: 'سفارش‌ها', to: '/account/orders' },
  { icon: 'shield', label: 'احراز هویت', short: 'احراز', to: '/account/verification' },
  { icon: 'wallet', label: 'کیف پول', short: 'کیف پول', to: '/account/wallet' },
  { icon: 'chat', label: 'پشتیبانی', short: 'پشتیبانی', to: '/account/support' },
  { icon: 'user', label: 'اطلاعات حساب', short: 'حساب', to: '/account/profile' },
]

const active = computed(() => nav.findIndex((n) => route.path === n.to || route.path.startsWith(n.to + '/')))
// QA-06: the level can change between pages (a request sent, a review finished).
watch(() => route.path, () => void loadVerification(), { immediate: true })
const go = (index: number) => router.push(nav[index].to)

// Under `?fixture=design` the button is only drawn (QA must not sign anyone out).
async function signOut() {
  if (designSession) return
  await logout()
  await router.replace('/')
}

// Tabs reveals the selected pill on mount, but before the web fonts load the strip is narrower,
// so a tab near the end («حساب») stays clipped. Re-run the same reveal once the fonts are in.
// ponytail: belongs in Tabs.vue (re-reveal on document.fonts.ready); move it there when that file is in scope.
const head = ref<HTMLElement | null>(null)
onMounted(() => {
  document.fonts?.ready.then(() => {
    const c = head.value?.querySelector<HTMLElement>('.bx-tabs')
    const t = c?.querySelector('.is-on')
    if (!c || !t) return
    const cr = c.getBoundingClientRect()
    const tr = t.getBoundingClientRect()
    if (tr.left < cr.left) c.scrollLeft -= cr.left - tr.left + 16
    else if (tr.right > cr.right) c.scrollLeft += tr.right - cr.right + 16
  })
})
</script>

<template>
  <div :class="['acct', { 'acct--bare': !shell.chrome }]">
    <aside v-if="shell.chrome && isDesktop" class="acct__aside" aria-label="حساب من">
      <div class="acct__who">
        <span class="acct__avatar"><Icon name="user" :size="22" /></span>
        <div class="acct__id">
          <bdi class="bx-id">{{ customer?.phone }}</bdi>
          <VerificationChip v-if="customer && customer.verification !== 'none'" :status="customer.verification" size="sm" />
        </div>
      </div>
      <nav class="acct__nav" aria-label="بخش‌های حساب">
        <BxLink v-for="(n, i) in nav" :key="n.to" :to="n.to" :class="['acct__link', { 'is-on': i === active }]" :aria-current="i === active ? 'page' : undefined">
          <Icon :name="n.icon" :size="18" />{{ n.label }}
        </BxLink>
      </nav>
      <Button variant="ghost" size="sm" icon="logout" @click="signOut">خروج</Button>
    </aside>
    <div v-if="shell.chrome && !isDesktop" ref="head" class="acct__head">
      <div class="acct__title">
        <h1>حساب من</h1>
        <bdi class="bx-id">{{ customer?.phone }}</bdi>
      </div>
      <Tabs variant="pill" :items="nav.map((n) => n.short)" :active="active" @update:active="go" />
    </div>
    <RouterView />
  </div>
</template>

<style>
.acct { display: flex; flex-direction: column; gap: 18px; padding: var(--space-4) var(--space-4) var(--space-8); min-width: 0; }
.acct--bare { display: contents; }
.acct__head { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.acct__title { display: flex; flex-direction: column; gap: 2px; }
.acct__title h1 { font-size: 20px; line-height: 32px; font-weight: 900; }
.acct__title .bx-id { font-size: 13px; color: var(--fg-3); text-align: end; }
/* Page <main> of every panel screen. */
.acct-page { display: flex; flex-direction: column; gap: 18px; min-width: 0; }

@media (min-width: 1200px) {
  .acct { width: 100%; max-width: var(--content-max); box-sizing: border-box; margin: 0 auto; padding: var(--space-8) var(--space-8) 64px; flex-direction: row; flex-wrap: wrap; gap: var(--space-6); align-items: flex-start; }
  .acct__aside { flex: 0 0 var(--sidebar-w); box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; padding: 18px; background: var(--surface); border: 1px solid var(--line); border-radius: 24px; }
  .acct__who { display: flex; align-items: center; gap: 10px; padding-bottom: var(--space-3); border-bottom: 1px solid var(--line); }
  .acct__avatar { width: 44px; height: 44px; border-radius: 50%; background: var(--brand-soft); color: var(--brand-fg); display: grid; place-items: center; flex: none; }
  .acct__id { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; align-items: flex-start; }
  .acct__id .bx-id { font-size: 14px; font-weight: 800; text-align: end; }
  .acct__nav { display: flex; flex-direction: column; gap: var(--space-1); }
  .acct__link { display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 var(--space-3); border-radius: var(--radius-md); color: var(--fg-2); font-size: 14px; font-weight: 700; text-decoration: none; }
  .acct__link.is-on { background: var(--brand-soft); color: var(--brand-fg); font-weight: 800; }
  .acct-page { flex: 999 1 560px; gap: var(--space-5); }
}
</style>
