<script setup lang="ts">
// s4-account-orders (C01): wallet + verification summary, the customer's orders with a status filter.
import { computed, ref, watchEffect } from 'vue'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { Button, OrderCard, Pagination, Tabs, VerificationChip } from '@/ds'
import BxLink from '@/ds/_Link.vue'
import { useScreen } from '@/fixtures'
import { formatToman } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'
import { kycStatus } from '@/lib/kyc'
import { faWhen, ordersList, toman, walletGet, type OrderDto } from '@/lib/orders'
import { levelChip } from '@bixyshop/shared'

type Fixture = typeof import('@/fixtures/screens/s4-account-orders').default
type Card = Fixture['desktop']['orders'][number]

/** One order card: payment chip, rows done, the fulfilment summary (D36: refunded/cancelled are finished). */
function card(o: OrderDto): Card {
  const unpaid = ['KYC_REQUIRED', 'REVIEW_REQUIRED', 'PAYMENT_PENDING'].includes(o.status)
  const status = o.status === 'REFUNDED' ? 'refunded' : o.status === 'CANCELLED' || o.status === 'QUOTE_EXPIRED' ? 'canceled' : o.status === 'PAYMENT_FAILED' ? 'failed' : unpaid ? 'unpaid' : undefined
  return {
    id: String(o.number),
    date: faWhen(o.createdAt),
    total: toman(o.totalIrr),
    payment: status === 'refunded' ? 'refunded' : unpaid || status === 'failed' || status === 'canceled' ? 'pending' : 'confirmed',
    done: o.lines.filter((l) => l.status === 'delivered').length,
    rows: o.lines.length,
    items: o.lines.map((l) => `${l.label} ${l.gameName}`),
    ...(status ? { status } : {}),
  } as Card
}
// BIXY-05 loader: the buyer's orders (server paging), wallet balance and verification chip.
async function load(): Promise<Fixture> {
  const [list, wallet, kyc] = [await ordersList(1), await walletGet(), await kycStatus()]
  const orders = list.orders.map(card)
  const finished = orders.filter((o) => o.status === 'refunded' || o.status === 'canceled' || o.done >= o.rows).length
  const board = { orders, page: list.page, pages: list.pages }
  return {
    cartCount: 0,
    user: 'حساب من',
    walletBalance: toman(wallet.balanceIrr),
    verification: levelChip(kyc.level, kyc.request),
    filters: [
      { label: 'همه', count: list.total },
      { label: 'در حال انجام', count: orders.length - finished },
      { label: 'انجام‌شده', count: finished },
    ],
    mobile: board,
    desktop: board,
  } as unknown as Fixture
}

const { data: fx, state: screen, retry } = useScreen<Fixture>('s4-account-orders', { load, isEmpty: (d) => !d.desktop.orders.length })

useShell(() => ({ tab: 3, user: fx.value?.user ?? null, cartCount: fx.value?.cartCount ?? null }))

const board = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))

const filter = ref(0)
const page = ref(1)
watchEffect(() => {
  if (board.value) page.value = board.value.page
})

// API: GET /account/orders?status=&page= — the filter and the page are server-side; until then the loaded page is narrowed locally.
// D36: a refunded (or canceled) order is finished: it goes under «انجام‌شده» with its «برگشت وجه شد» chip.
const finished = (o: { done: number; rows: number; status?: string }) => o.status === 'refunded' || o.status === 'canceled' || o.done >= o.rows
const orders = computed(() =>
  (board.value?.orders ?? []).filter((o) => filter.value === 0 || (filter.value === 1) !== finished(o)),
)
</script>

<template>
  <main v-if="fx && board" class="acct-page">
    <div class="ord-sum">
      <div class="ord-sum__card">
        <div class="ord-sum__text">
          <span class="ord-sum__label">موجودی کیف پول</span>
          <b class="ord-sum__amount">{{ formatToman(fx.walletBalance) }} <span>تومان</span></b>
        </div>
        <Button v-if="isDesktop" variant="secondary" size="sm" icon="plus" :to="{ name: 'account-wallet' }">شارژ</Button>
        <BxLink v-else class="ord-sum__link" :to="{ name: 'account-wallet' }">شارژ کیف پول</BxLink>
      </div>
      <div class="ord-sum__card">
        <div class="ord-sum__text ord-sum__text--chip">
          <span class="ord-sum__label">احراز هویت</span>
          <VerificationChip :status="fx.verification" :size="isDesktop ? undefined : 'sm'" />
        </div>
        <Button v-if="isDesktop" variant="ghost" size="sm" icon-end="chevron-left" :to="{ name: 'account-verification' }">سقف‌ها</Button>
        <BxLink v-else class="ord-sum__link" :to="{ name: 'account-verification' }">دیدن سقف‌ها</BxLink>
      </div>
    </div>

    <section class="ord" aria-labelledby="ord-title">
      <div class="ord__head">
        <component :is="isDesktop ? 'h1' : 'h2'" id="ord-title" class="ord__title">سفارش‌ها</component>
        <Tabs v-model:active="filter" :items="fx.filters" />
      </div>
      <div class="ord__list">
        <OrderCard v-for="o in orders" :key="o.id" v-bind="o" :to="{ name: 'account-order', params: { orderId: o.id } }" />
      </div>
      <NoResults v-if="!orders.length" @clear="filter = 0" />
      <div class="ord__pages">
        <!-- DS-07: mobile appends the next page (API: GET /account/orders?page=page+1) -->
        <Pagination v-if="isDesktop" v-model:page="page" :pages="board.pages" />
        <Button v-else-if="page < board.pages" variant="secondary" @click="notConnected('OrdersPage:more (account)')">نمایش بیشتر</Button>
      </div>
    </section>
  </main>
  <PageState v-else :state="screen" :empty="{ title: 'هنوز سفارشی ثبت نکرده‌اید', action: { label: 'دیدن بازی‌ها', to: '/games' } }" @retry="retry" />
</template>

<style scoped>
.ord-sum { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.ord-sum__card { display: flex; flex-direction: column; gap: 6px; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-lg); }
.ord-sum__text { display: contents; }
.ord-sum__label { font-size: 12px; line-height: 18px; color: var(--fg-3); }
.ord-sum__amount { font-size: 16px; line-height: 26px; font-weight: 900; }
.ord-sum__amount span { font-size: 11px; font-weight: 500; color: var(--fg-3); }
.ord-sum__link { display: inline-flex; align-items: center; min-height: 44px; font-size: 12px; font-weight: 700; color: var(--brand-fg); text-decoration: none; }

.ord { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }
.ord__head, .ord__list { display: contents; }
.ord__title { font-size: 18px; line-height: 28px; font-weight: 800; }
.ord__pages { display: flex; justify-content: center; }

@media (min-width: 768px) {
  .ord__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); align-items: start; }
}

@media (min-width: 1200px) {
  .ord-sum { gap: var(--space-4); }
  .ord-sum__card { flex-direction: row; align-items: center; justify-content: space-between; gap: var(--space-3); padding: 18px 20px; }
  .ord-sum__text { display: flex; flex-direction: column; gap: 2px; align-items: flex-start; }
  .ord-sum__text--chip { gap: 6px; }
  .ord-sum__amount { font-size: 20px; line-height: 30px; }
  .ord-sum__amount span { font-size: 12px; }
  .ord { gap: var(--space-5); }
  .ord__head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; }
  .ord__title { font-size: 24px; line-height: 36px; font-weight: 900; }
}
</style>
