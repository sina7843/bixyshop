<script setup lang="ts">
// s5-admin-orders (A01, A02): order list of the admin / colleague panel.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ContextFilter from '@/components/ContextFilter.vue'
import { Button, Checkbox, FilterBar, FulfillmentChip, IconButton, Pagination, PaymentChip, Tabs, VerificationChip } from '@/ds'
import type { FilterChip } from '@/ds/FilterBar.vue'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { useScreen } from '@/fixtures'
import { faDigits, formatToman, samePhone } from '@/lib/format'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'
import { ORDER_STATUS_FA, adminOrders, faWhen, lineChip, orderChip, paymentChip, toman } from '@/lib/orders'
import { levelChip } from '@bixyshop/shared'

const route = useRoute()
type Fixture = typeof import('@/fixtures/screens/s5-admin-orders').default
const TABS = ['all', 'unpaid', 'queue', 'followup', 'refund', 'done'] as const
const TAB_FA = ['همه', 'در انتظار پرداخت', 'در صف', 'نیازمند پیگیری', 'برگشت وجه', 'انجام‌شده']
const tab = ref(0)
const page = ref(1)

// BIXY-05 loader: server-side tab, customer filter and paging (PRD §7 queue filters).
async function load(): Promise<Fixture> {
  const customer = typeof route.query.customer === 'string' ? route.query.customer : ''
  const r = await adminOrders(TABS[tab.value] ?? 'all', page.value, customer)
  const rows = r.orders.map((o) => {
    const done = o.lines.filter((l) => l.status === 'delivered').length
    const paid = paymentChip(o.status) === 'confirmed'
    const owners = [...new Set(o.lines.map((l) => l.assignee).filter(Boolean))]
    return {
      id: String(o.number),
      date: faWhen(o.createdAt),
      phone: o.phone,
      ver: levelChip(o.level, null),
      items: o.lines.map((l) => `${l.label} ${l.gameName}`).join('، '),
      total: toman(o.totalIrr),
      payment: paymentChip(o.status),
      ful: paid ? (o.lines.length === 1 ? lineChip(o.lines[0]!.status) : orderChip(o.lines)) : null,
      rows: paid ? `${faDigits(done)} از ${faDigits(o.lines.length)} انجام شد` : o.status === 'REVIEW_REQUIRED' ? 'در انتظار احراز' : o.status === 'PAYMENT_PENDING' ? 'منتظر پرداخت' : ORDER_STATUS_FA[o.status],
      owner: owners.length ? owners.join('، ') : paid ? 'بدون مسئول' : '—',
      sel: false,
    }
  })
  const counts = [r.counts.all, r.counts.unpaid, r.counts.queue, r.counts.followup, r.counts.refund, r.counts.done]
  return {
    tabsTop: TAB_FA.map((label, i) => ({ label, count: counts[i] ?? 0 })),
    page: r.page,
    pages: r.pages,
    mobile: { chips: [], rows },
    desktop: { chips: [], rows, shown: `${faDigits(rows.length)} از ${faDigits(r.total)} سفارش` },
  } as unknown as Fixture
}

const { data: fx, state: screen, retry } = useScreen<Fixture>('s5-admin-orders', { load })

const board = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))
// C2: the customers sheet's «سفارش‌ها» opens the list for one customer (?customer=<phone>).
const router = useRouter()
const clearFilters = () => void router.replace({ query: {} })
const customer = computed(() => (typeof route.query.customer === 'string' ? route.query.customer : ''))
const rows = computed(() => (board.value?.rows ?? []).filter((r) => !customer.value || samePhone(r.phone, customer.value)))

// API: GET /admin/orders?tab&chips&query&page — the list is filtered and paged by the server.
const query = ref('')
const chips = ref<FilterChip[]>([])
const selected = ref<Record<string, boolean>>({})
const filterEl = ref<HTMLElement | null>(null)

watch(
  board,
  (b) => {
    if (!b || !fx.value) return
    chips.value = b.chips.map((c) => ({ ...c }))
    selected.value = Object.fromEntries(b.rows.map((r) => [r.id, r.sel]))
    page.value = fx.value.page
  },
  { immediate: true },
)
// Live: tab and page are server-side; changing them reloads the list.
watch([tab, page], ([t, pg], [ot]) => {
  if (!fx.value?.mobile.chips.length && (t !== ot || pg !== fx.value?.page)) {
    if (t !== ot) page.value = 1
    void retry()
  }
})

const selectedCount = computed(() => rows.value.filter((r) => selected.value[r.id]).length)
const allSelected = computed(() => rows.value.length > 0 && selectedCount.value === rows.value.length)
const activeFilters = computed(() => chips.value.filter((c) => c.on).length)

function setAll(on: boolean) {
  selected.value = Object.fromEntries(rows.value.map((r) => [r.id, on]))
}
function focusFilters() {
  filterEl.value?.querySelector('input')?.focus()
}
function assign() {
  // API: POST /admin/orders/assign { orderIds, staffId } — opens the colleague picker (not drawn on this board).
  notConnected('OrdersPage:assign')
}
function exportFile() {
  // API: GET /admin/orders/export with the current filters.
  notConnected('OrdersPage:exportFile')
}
</script>

<template>
  <main v-if="fx && board" class="adm-page ord">
    <ContextFilter v-if="customer" text="سفارش‌های مشتری" :value="customer" />
    <template v-if="isDesktop">
      <div class="ord__head">
        <div class="ord__titles">
          <h1 class="ord__h1">سفارش‌ها</h1>
          <p class="ord__lead">هر سفارش چند ردیف دارد؛ هر ردیف یک بسته برای یک اکانت است.</p>
        </div>
        <Button variant="secondary" size="sm" icon="file" @click="exportFile">خروجی فایل</Button>
      </div>

      <section class="ord__card" aria-label="فهرست سفارش‌ها">
        <Tabs v-model:active="tab" :items="fx.tabsTop" />
        <FilterBar v-model:chips="chips" v-model:query="query" search="شماره سفارش، موبایل مشتری یا آی‌دی بازی" />
        <div v-if="selectedCount" class="ord__bulk">
          <span class="ord__bulk-count" aria-live="polite">{{ faDigits(selectedCount) }} سفارش انتخاب شده</span>
          <Button variant="ghost" size="sm" icon="user" @click="assign">تخصیص به همکار</Button>
          <Button variant="ghost" size="sm" icon="x" @click="setAll(false)">لغو انتخاب</Button>
        </div>
        <div class="ord__scroll" tabindex="0" role="region" aria-label="جدول سفارش‌ها، با اسکرول افقی">
          <table class="ord__table">
            <thead>
              <tr>
                <th class="ord__th ord__th--check">
                  <span class="bx-sr">انتخاب</span>
                  <Checkbox
                    aria-label="انتخاب همه سفارش‌ها"
                    :checked="allSelected"
                    :indeterminate="selectedCount > 0 && !allSelected"
                    @update:checked="setAll"
                  />
                </th>
                <th class="ord__th" scope="col">سفارش</th>
                <th class="ord__th" scope="col">مشتری</th>
                <th class="ord__th" scope="col">اقلام</th>
                <th class="ord__th" scope="col">مبلغ (تومان)</th>
                <th class="ord__th" scope="col">پرداخت</th>
                <th class="ord__th" scope="col">ردیف‌ها</th>
                <th class="ord__th ord__th--last" scope="col">مسئول</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.id" :class="{ 'is-sel': selected[r.id] }">
                <td class="ord__td"><Checkbox v-model:checked="selected[r.id]" :aria-label="`انتخاب سفارش ${r.id}`" /></td>
                <td class="ord__td">
                  <RouterLink class="ord__id" :to="{ name: 'admin-order', params: { orderId: r.id } }"><bdi class="bx-id">#{{ r.id }}</bdi></RouterLink>
                  <div class="ord__sub">{{ r.date }}</div>
                </td>
                <td class="ord__td">
                  <bdi class="bx-id">{{ r.phone }}</bdi>
                  <div class="ord__ver"><VerificationChip :status="r.ver" size="sm" /></div>
                </td>
                <td class="ord__td ord__td--items" dir="auto">{{ r.items }}</td>
                <td class="ord__td ord__td--total">{{ formatToman(r.total) }}</td>
                <td class="ord__td"><PaymentChip :status="r.payment" size="sm" /></td>
                <td class="ord__td">
                  <div class="ord__ful">
                    <FulfillmentChip v-if="r.ful" :status="r.ful" size="sm" />
                    <span class="ord__sub">{{ r.rows }}</span>
                  </div>
                </td>
                <td class="ord__td ord__td--owner">{{ r.owner }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <NoResults v-if="!rows.length" @clear="clearFilters" />
        <div class="ord__foot">
          <span class="ord__shown">{{ fx.desktop.shown }}</span>
          <Pagination v-model:page="page" :pages="fx.pages" />
        </div>
      </section>
    </template>

    <template v-else>
      <div class="ord__mhead">
        <h1 class="ord__h1">سفارش‌ها</h1>
        <IconButton icon="filter" label="فیلترها" :badge="activeFilters || undefined" @click="focusFilters" />
      </div>
      <div ref="filterEl">
        <FilterBar v-model:chips="chips" v-model:query="query" search="شماره سفارش یا موبایل" />
      </div>
      <Tabs v-model:active="tab" :items="fx.tabsTop" />
      <RouterLink v-for="r in rows" :key="r.id" class="ord__item" :to="{ name: 'admin-order', params: { orderId: r.id } }">
        <div class="ord__row">
          <b class="ord__item-id"><bdi class="bx-id">#{{ r.id }}</bdi> <span class="ord__item-date">{{ r.date }}</span></b>
          <PaymentChip :status="r.payment" size="sm" />
        </div>
        <span class="ord__item-items" dir="auto">{{ r.items }}</span>
        <div class="ord__row ord__item-meta">
          <bdi class="bx-id ord__grow">{{ r.phone }}</bdi>
          <span>مسئول: {{ r.owner }}</span>
        </div>
        <div class="ord__row ord__item-foot">
          <FulfillmentChip v-if="r.ful" :status="r.ful" size="sm" />
          <span class="ord__sub ord__grow">{{ r.rows }}</span>
          <b class="ord__item-total">{{ formatToman(r.total) }} <span class="ord__unit">تومان</span></b>
        </div>
      </RouterLink>
      <NoResults v-if="!rows.length" @clear="clearFilters" />
      <div class="ord__pager">
        <!-- DS-07: mobile appends the next page (API: GET /admin/orders?page=page+1) -->
        <Button v-if="page < fx.pages" variant="secondary" @click="notConnected('OrdersPage:more (admin)')">نمایش بیشتر</Button>
      </div>
    </template>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
/* The design root sets font-family: var(--font-sans), so page text (not DS components) uses Ravi digits. */
.ord { font-family: var(--font-sans); }
.ord__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.ord__sub { font-size: 11.5px; color: var(--fg-3); }
.ord__grow { flex-grow: 1; }

/* mobile */
.ord__mhead { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ord__item { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3) 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 16px; color: var(--fg); text-decoration: none; }
.ord__row { display: flex; align-items: center; gap: var(--space-2); }
.ord__item-id { flex-grow: 1; font-size: 14px; font-weight: 800; }
.ord__item-date { font-size: 11.5px; font-weight: 500; color: var(--fg-3); }
.ord__item-items { font-size: 12.5px; line-height: 20px; color: var(--fg-2); text-align: start; }
.ord__item-meta { font-size: 12px; color: var(--fg-3); }
.ord__item-foot { padding-top: var(--space-2); border-top: 1px solid var(--line); }
.ord__item-total { font-size: 13px; font-weight: 800; }
.ord__unit { font-size: 11px; font-weight: 500; color: var(--fg-3); }
.ord__pager { display: flex; justify-content: center; }

/* desktop */
.ord__head { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.ord__titles { display: flex; flex-direction: column; gap: 2px; }
.ord__lead { margin: 0; font-size: 13px; line-height: 22px; color: var(--fg-2); }
.ord__card { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-lg); min-width: 0; }
.ord__bulk { display: flex; align-items: center; gap: 10px; padding: var(--space-2) var(--space-3); background: var(--brand-soft); border-radius: 12px; font-size: 13px; font-weight: 700; color: var(--brand-fg); }
.ord__bulk-count { flex-grow: 1; }
.ord__scroll { overflow-x: auto; }
.ord__table { width: 100%; min-width: 1000px; border-collapse: separate; border-spacing: 0; font-size: 13px; line-height: 20px; }
.ord__th { text-align: start; padding: var(--space-2) var(--space-3); background: var(--surface-2); color: var(--fg-2); font-size: 12px; font-weight: 800; }
.ord__th--check { width: 40px; border-radius: 0 10px 10px 0; }
.ord__th--last { border-radius: 10px 0 0 10px; }
.ord__td { padding: 10px var(--space-3); border-bottom: 1px solid var(--line); }
.is-sel { background: var(--brand-soft); }
.ord__td--items { color: var(--fg-2); max-width: 220px; text-align: start; }
.ord__td--total { font-weight: 800; }
.ord__td--owner { color: var(--fg-2); }
.ord__id { color: var(--brand-fg); font-weight: 800; text-decoration: none; }
.ord__ver { margin-top: 2px; }
.ord__ful { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
.ord__foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
.ord__shown { font-size: 12px; color: var(--fg-3); }

@media (min-width: 1200px) {
  .ord__h1 { font-size: 24px; line-height: 36px; }
}
</style>
