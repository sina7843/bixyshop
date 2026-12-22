<script setup lang="ts">
// s2-colleague-queue (A01): shared colleague queue. Mobile = QueueCard list, desktop = stats + table.
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { Button, FilterBar, FulfillmentChip, IconButton, Notice, Pagination, PaymentChip, QueueCard, StatCard, Tabs, VerificationChip } from '@/ds'
import type { FilterChip } from '@/ds/FilterBar.vue'
import { useScreen } from '@/fixtures'
import { asset } from '@/lib/assets'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected, toast } from '@/lib/toast'
import { ApiError, errorMessage } from '@/lib/api'
import { adminQueue, faWhen, lineChip, rowAction, type QueueRow } from '@/lib/orders'
import { staff } from '@/lib/session'
import { faDigits } from '@/lib/format'
import { levelChip } from '@bixyshop/shared'

type Fixture = typeof import('@/fixtures/screens/s2-colleague-queue').default
const TAKEN_NOTICE = (id: string) => ({ title: 'این ردیف را همکار دیگری برداشت', text: `ردیف ‎#${id} را همکار دیگری زودتر برداشت. ردیف بعدی صف را بردارید.` })
const lostClaim = ref<string | null>(null)

// BIXY-05 loader: the shared queue of paid rows (codes go out automatically and never appear here), my rows,
// follow-ups and today's deliveries. The server decides who holds a row; first claim wins.
async function load(): Promise<Fixture> {
  const tabs = ['queue', 'mine', 'followup', 'done'] as const
  const res = [] as Awaited<ReturnType<typeof adminQueue>>[]
  for (const t of tabs) res.push(await adminQueue(t))
  const seen = new Set<string>()
  const all: QueueRow[] = []
  for (const r of res.flatMap((x) => x.rows)) if (!seen.has(`${r.number}-${r.lineNo}`)) seen.add(`${r.number}-${r.lineNo}`), all.push(r)
  const c = res[0]!.counts
  const state = (r: QueueRow) => (r.assignee?.me ? 'mine' : r.assignee && r.status === 'in_progress' ? 'taken' : 'free')
  const base = (r: QueueRow) => ({
    orderId: String(r.number),
    game: r.gameName,
    pkg: r.label,
    account: r.fields[0]?.value ?? '—',
    payment: 'confirmed',
    verification: levelChip(r.level, null),
    fulfillment: lineChip(r.status),
    ago: faWhen(r.updatedAt),
    state: r.held ? 'taken' : state(r),
  })
  const notice = lostClaim.value ? TAKEN_NOTICE(lostClaim.value) : null
  const tabItems = [{ label: 'در صف', count: c.queue }, { label: 'مال من', count: c.mine }, { label: 'نیازمند پیگیری', count: c.followup }, { label: 'واریز شده', count: c.done }]
  return {
    title: 'صف مشترک',
    lead: 'ردیف‌هایی که پرداختشان تأیید شده و منتظر انجام‌اند. هر ردیف یک بسته برای یک اکانت است.',
    mobile: {
      header: { title: 'پنل همکاران', user: staff.value?.name ?? 'همکار', notifications: 0 },
      tabs: tabItems.map((t) => ({ ...t, label: t.label === 'نیازمند پیگیری' ? 'پیگیری' : t.label })),
      chips: [],
      notice,
      cards: all.map((r) => ({ ...base(r), row: r.lineNo, of: r.of, service: '', owner: r.assignee ? (r.assignee.me ? 'شما' : r.assignee.name) : '' })),
      tabBar: null,
    },
    desktop: {
      panel: null,
      stats: [
        { icon: 'layers', tone: 'brand', label: 'در صف', value: faDigits(c.queue), hint: '' },
        { icon: 'user', tone: 'brand', label: 'مال من', value: faDigits(c.mine), hint: '' },
        { icon: 'alert', tone: 'warn', label: 'نیازمند پیگیری', value: faDigits(c.followup), hint: '' },
        { icon: 'check-circle', tone: 'ok', label: 'واریز شد امروز', value: faDigits(c.done), hint: '' },
      ],
      tabs: tabItems,
      search: 'جست‌وجوی سفارش، آی‌دی یا بازی',
      chips: [],
      notice,
      rows: all.map((r) => ({ ...base(r), id: `${r.number}-${r.lineNo}`, rowFa: `${faDigits(r.lineNo)} از ${faDigits(r.of)}`, owner: r.assignee ? (r.assignee.me ? 'شما' : r.assignee.name) : '—' })),
      page: 1,
      pages: 1,
    },
  } as unknown as Fixture
}

const { data: fx, state: screen, retry } = useScreen<Fixture>('s2-colleague-queue', { load })
const router = useRouter()
// V-04: `?state=login` adds a login-delivery row (staging review state).
const route = useRoute()
const loginState = computed(() => route.query.state === 'login')
function revealSecret(id: string) {
  // API: POST /admin/orders/:orderId/rows/:row/secret (assignee only, row «در حال انجام»; audited: who, when, which row).
  notConnected('QueuePage:نمایش رمز')
}
const symbol = asset('Logos/bixy-symbol-orange.svg')

// The colleague board has its own mobile top bar (no search) and its own TabBar.
useShell(() => {
  const p = fx.value?.desktop.panel
  return {
    header: false,
    tab: fx.value?.mobile.tabBar ? 0 : -1, // QA-18: with the layout's own tabs the route decides
    tabs: fx.value?.mobile.tabBar ? fx.value.mobile.tabBar.map((t) => ({ ...t })) : null,
    panel: p && isDesktop.value ? { ...p, sections: p.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i })) })), flush: true } : null,
  }
})

const tab = ref(0)
const query = ref('')
const page = ref(1)
const chips = ref<FilterChip[]>()
const chipList = computed<FilterChip[]>({
  get: () => chips.value ?? (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile).chips.map((c) => ({ ...c })) : []),
  set: (v) => (chips.value = v), // API: GET /admin/queue?filters= (the server applies chip filters)
})

// Rows whose claim request is in flight. The server answers mine | taken (first claim wins).
const claiming = reactive(new Set<string>())
const live = computed(() => !!fx.value && !fx.value.desktop.panel)
async function claim(id: string) {
  if (!live.value) return notConnected('QueuePage:claim')
  const [order, row] = id.split('-')
  claiming.add(id)
  try {
    await rowAction(order!, Number(row), 'claim')
    lostClaim.value = null
    toast('ردیف برداشته شد')
  } catch (e) {
    if (e instanceof ApiError && (e.details as { reason?: string })?.reason === 'TAKEN') lostClaim.value = id
    else toast(errorMessage(e), 'err')
  } finally {
    claiming.delete(id)
  }
  await retry()
}
const refreshing = ref(false)
async function refresh() {
  if (!live.value) return notConnected('QueuePage:refresh')
  refreshing.value = true
  await retry()
  refreshing.value = false
}

const clearFilters = () => ((tab.value = 0), (query.value = ''))
const orderTo = (orderId: string) => `/admin/orders/${orderId}`

// ponytail: tabs and search narrow the loaded sample rows locally; server-side filtering replaces this with the API stage.
function visible<T extends { state: string; fulfillment: string; game: string; account: string }>(list: readonly T[], idOf: (r: T) => string): T[] {
  const q = query.value.trim().toLowerCase()
  return list.filter((r) => {
    if (tab.value === 0 && r.fulfillment === 'done') return false
    if (tab.value === 1 && r.state !== 'mine') return false
    if (tab.value === 2 && r.fulfillment !== 'followup') return false
    if (tab.value === 3 && r.fulfillment !== 'done') return false
    return !q || idOf(r).includes(q) || r.account.includes(q) || r.game.toLowerCase().includes(q)
  })
}
const cards = computed(() => (fx.value ? visible(loginState.value && fx.value.mobile.loginCard ? [...fx.value.mobile.cards, fx.value.mobile.loginCard] : fx.value.mobile.cards, (c) => `${c.orderId}-${c.row}`) : []))
const rows = computed(() => (fx.value ? visible(loginState.value && fx.value.desktop.loginRow ? [...fx.value.desktop.rows, fx.value.desktop.loginRow] : fx.value.desktop.rows, (r) => r.id) : []))
// Only the assignee of a row in progress may reveal its «رمز» field.
const canReveal = (r: { state: string; fulfillment: string }) => 'secret' in r && r.state === 'mine' && r.fulfillment === 'progress'
</script>

<template>
  <header v-if="fx && !isDesktop" class="q-top">
    <img :src="symbol" alt="بیکسی‌شاپ" class="q-top__symbol" />
    <div class="q-top__who">
      <b class="q-top__title">{{ fx.mobile.header.title }}</b>
      <span class="q-top__user">{{ fx.mobile.header.user }}</span>
    </div>
    <IconButton @click="notConnected('QueuePage:اعلان‌ها')" icon="bell" label="اعلان‌ها" :badge="fx.mobile.header.notifications" />
  </header>

  <main v-if="fx" class="adm-page q">
    <div class="q-head">
      <div class="q-head__text">
        <h1 class="q-head__title">{{ fx.title }}</h1>
        <p class="q-head__lead">{{ fx.lead }}</p>
      </div>
      <Button v-if="isDesktop" variant="secondary" icon="refresh" :loading="refreshing" @click="refresh">به‌روزرسانی صف</Button>
    </div>

    <template v-if="isDesktop">
      <div class="q-stats">
        <StatCard v-for="s in fx.desktop.stats" :key="s.label" :icon="s.icon" :tone="s.tone" :label="s.label" :value="s.value" :hint="s.hint || undefined" />
      </div>

      <Notice v-if="fx.desktop.notice" tone="warn" :title="fx.desktop.notice.title">{{ fx.desktop.notice.text }}</Notice>

      <section class="q-panel" :aria-label="fx.title">
        <div class="q-panel__bar">
          <Tabs v-model:active="tab" :items="[...fx.desktop.tabs]" />
          <FilterBar v-model:chips="chipList" v-model:query="query" :search="fx.desktop.search" />
        </div>
        <div tabindex="0" role="region" aria-label="جدول، با اسکرول افقی" class="q-scroll">
          <table class="q-table">
            <thead>
              <tr>
                <th scope="col">سفارش و ردیف</th>
                <th scope="col">بازی و بسته</th>
                <th scope="col">اکانت مقصد</th>
                <th scope="col">پرداخت</th>
                <th scope="col">احراز</th>
                <th scope="col">انجام</th>
                <th scope="col">مسئول</th>
                <th scope="col">اقدام</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.id">
                <td>
                  <div class="q-cell">
                    <bdi class="bx-id q-id">#{{ r.id }}</bdi>
                    <span class="q-sub">ردیف {{ r.rowFa }}، {{ r.ago }}</span>
                  </div>
                </td>
                <td>
                  <div class="q-cell">
                    <b class="q-pkg">{{ r.pkg }}</b>
                    <span dir="auto" class="q-game">{{ r.game }}</span>
                  </div>
                </td>
                <td><bdi class="bx-id q-acc">{{ r.account }}</bdi></td>
                <td><PaymentChip :status="r.payment" size="sm" /></td>
                <td><VerificationChip :status="r.verification" size="sm" /></td>
                <td><FulfillmentChip :status="r.fulfillment" size="sm" /></td>
                <td class="q-owner">{{ r.owner }}</td>
                <td>
                  <Button v-if="r.state === 'free'" variant="primary" size="sm" icon="hand" :loading="claiming.has(r.id)" @click="claim(r.id)">برداشتن</Button>
                  <Button v-else-if="r.state === 'mine'" variant="ghost" size="sm" icon-end="chevron-left" :to="orderTo(r.orderId)">جزئیات و ثبت</Button>
                  <Button v-if="canReveal(r)" variant="ghost" size="sm" icon="eye" @click="revealSecret(r.id)">نمایش رمز</Button>
                  <span v-else class="q-taken">برداشته شده</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <NoResults v-if="!rows.length" @clear="clearFilters" />
        <div class="q-pages">
          <!-- API: GET /admin/queue?page= -->
          <Pagination v-model:page="page" :pages="fx.desktop.pages" />
        </div>
      </section>
    </template>

    <template v-else>
      <Tabs v-model:active="tab" :items="[...fx.mobile.tabs]" />
      <FilterBar v-model:chips="chipList" v-model:query="query" />
      <Notice v-if="fx.mobile.notice" tone="warn" :title="fx.mobile.notice.title">{{ fx.mobile.notice.text }}</Notice>
      <div class="q-cards">
        <template v-for="c in cards" :key="`${c.orderId}-${c.row}`">
          <QueueCard
            @copy="copied"
            :order-id="c.orderId"
            :row="c.row"
            :of="c.of"
            :game="c.game"
            :service="c.service || undefined"
            :pkg="c.pkg"
            :account="c.account"
            :payment="c.payment"
            :verification="c.verification"
            :fulfillment="c.fulfillment"
            :owner="c.owner || undefined"
            :ago="c.ago"
            :state="claiming.has(`${c.orderId}-${c.row}`) ? 'claiming' : c.state"
            @claim="claim(`${c.orderId}-${c.row}`)"
            @deposit="router.push(orderTo(c.orderId))"
          />
          <Button v-if="canReveal(c)" variant="ghost" icon="eye" @click="revealSecret(`${c.orderId}-${c.row}`)">نمایش رمز</Button>
        </template>
      </div>
      <NoResults v-if="!cards.length" @clear="clearFilters" />
    </template>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.q-top { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 10px; height: 64px; padding: 0 var(--space-4); background: var(--surface); border-bottom: 1px solid var(--line); }
.q-top__symbol { width: 32px; height: 32px; flex: none; }
.q-top__who { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
.q-top__title { font-size: 15px; line-height: 22px; font-weight: 900; }
.q-top__user { font-size: 11.5px; line-height: 18px; color: var(--fg-3); }

.q { gap: var(--space-4); padding: var(--space-4) var(--space-4) var(--space-8); }
.q-head { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.q-head__text { display: flex; flex-direction: column; gap: var(--space-1); }
.q-head__title { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.q-head__lead { margin: 0; font-size: 13px; line-height: 22px; color: var(--fg-2); }
.q-cards { display: flex; flex-direction: column; gap: var(--space-3); }

.q-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-3); }
.q-panel { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); background: var(--surface); border: 1px solid var(--line); border-radius: 20px; }
.q-panel__bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; }
.q-scroll { overflow-x: auto; }
.q-table { width: 100%; min-width: 900px; border-collapse: separate; border-spacing: 0; font-size: 13px; line-height: 22px; }
.q-table th { text-align: start; padding: 10px 12px; background: var(--surface-2); color: var(--fg-2); font-size: 12px; font-weight: 800; }
.q-table th:first-child { border-start-start-radius: 12px; border-end-start-radius: 12px; }
.q-table th:last-child { border-start-end-radius: 12px; border-end-end-radius: 12px; }
.q-table td { padding: 14px 12px; border-bottom: 1px solid var(--line); vertical-align: middle; }
.q-cell { display: flex; flex-direction: column; }
.q-pkg, .q-id { font-weight: 800; }
.q-sub { font-size: 11.5px; line-height: 18px; color: var(--fg-3); }
.q-game { font-size: 12px; line-height: 18px; color: var(--fg-2); }
.q-acc { font-weight: 700; }
.q-table td.q-owner { color: var(--fg-2); }
.q-taken { font-size: 12px; color: var(--fg-3); }
.q-pages { display: flex; justify-content: center; }

@media (min-width: 1200px) {
  .q { gap: 20px; padding: 28px var(--space-8) var(--space-12); }
  .q-head__title { font-size: 24px; line-height: 36px; }
  .q-head__lead { font-size: 14px; line-height: 24px; }
}
</style>
