<script setup lang="ts">
// s4-account-wallet (C04): balance, top-up through the gateway, wallet transactions. No bank withdrawal.
import { computed, ref, watchEffect } from 'vue'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { Button, DataTable, Icon, Notice, Pagination, SegmentedControl, Select, Tabs, TextField } from '@/ds'
import { useScreen } from '@/fixtures'
import { formatToman } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'
import { faWhen, toman, walletGet } from '@/lib/orders'

type Fixture = typeof import('@/fixtures/screens/s4-account-wallet').default
const AMOUNTS = [
  { value: '200000', label: '۲۰۰ هزار' },
  { value: '500000', label: '۵۰۰ هزار' },
  { value: '1000000', label: '۱ میلیون' },
  { value: '2000000', label: '۲ میلیون' },
]
// BIXY-05 loader: balance and history from the wallet ledger (refunds credit it, DECISIONS item 9). Top-up through
// the gateway is not built yet (stage notes F-UI-09); its form stays, «شارژ» answers «not connected».
async function load(): Promise<Fixture> {
  const w = await walletGet()
  return {
    cartCount: 0,
    user: 'حساب من',
    balance: toman(w.balanceIrr),
    topUp: { amount: '500000', min: 50000, help: 'شارژ کیف پول هنوز فعال نیست.' },
    mobile: { amounts: AMOUNTS.slice(0, 3) },
    desktop: { amounts: AMOUNTS },
    kinds: [
      { value: 'all', label: 'همه' },
      { value: 'in', label: 'شارژ و برگشت وجه' },
      { value: 'out', label: 'پرداخت' },
    ],
    tx: w.transactions.map((t) => {
      const a = toman(t.amountIrr)
      return { kind: a >= 0 ? 'in' : 'out', icon: t.kind === 'refund' ? 'refresh' : a >= 0 ? 'plus' : 'receipt', title: t.kindFa, ref: t.id.slice(0, 8).toUpperCase(), date: faWhen(t.createdAt), amount: a, balance: toman(t.balanceAfterIrr) }
    }),
    page: 1,
    pages: 1,
  } as unknown as Fixture
}

const { data: fx, state: screen, retry } = useScreen<Fixture>('s4-account-wallet', { load })

useShell(() => ({ tab: 4, user: fx.value?.user ?? null, cartCount: fx.value?.cartCount ?? null }))

const amounts = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile).amounts : []))

// Top-up: a preset fills the field; typing a custom amount clears the preset unless it equals one.
const preset = ref<string>()
const amount = ref('')
const paying = ref(false)
const page = ref(1)
watchEffect(() => {
  if (!fx.value) return
  preset.value = fx.value.topUp.amount
  amount.value = formatToman(fx.value.topUp.amount)
  page.value = fx.value.page
})

const FA = '۰۱۲۳۴۵۶۷۸۹'
/** Typed amount (Persian or Latin digits, separators ignored) as a plain digit string. */
const digitsOf = (s: string) => s.replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/\D/g, '')

function onPreset(v: string) {
  amount.value = formatToman(v)
}
function onAmount(v: string | undefined) {
  const d = digitsOf(v ?? '')
  amount.value = formatToman(d)
  preset.value = amounts.value.some((a) => a.value === d) ? d : ''
}
const tooLow = computed(() => !!fx.value && Number(digitsOf(amount.value) || 0) < fx.value.topUp.min)

function pay() {
  if (tooLow.value) return
  // API: POST /wallet/top-ups { amount } -> redirect to the payment gateway; the server validates the minimum.
  notConnected('WalletPage:pay')
}

// API: GET /wallet/transactions?kind=&page= — filter and paging are server-side; until then the loaded page is narrowed locally.
const kind = ref('all')
const kindIndex = computed({
  get: () => Math.max(0, fx.value?.kinds.findIndex((k) => k.value === kind.value) ?? 0),
  set: (i) => (kind.value = fx.value?.kinds[i]?.value ?? 'all'),
})
const signed = (n: number) => (n < 0 ? '−' : '+') + formatToman(Math.abs(n))
const rows = computed(() =>
  (fx.value?.tx ?? [])
    .filter((t) => kind.value === 'all' || t.kind === kind.value)
    .map((t) => ({ ...t, amount: signed(t.amount), balance: formatToman(t.balance) })),
)

const cols = [
  { key: 'title', label: 'شرح' },
  { key: 'ref', label: 'شماره پیگیری', ltr: true, width: 160 },
  { key: 'date', label: 'تاریخ', width: 160 },
  { key: 'amount', label: 'مبلغ (تومان)', align: 'left' as const, ltr: true, width: 160 },
  { key: 'balance', label: 'مانده', align: 'left' as const, ltr: true, width: 140 },
]
</script>

<template>
  <main v-if="fx" class="acct-page">
    <component :is="isDesktop ? 'h1' : 'h2'" class="wal__title" :class="{ 'bx-sr': !isDesktop }">کیف پول</component>

    <div class="wal__top">
      <section class="wal-bal" aria-labelledby="wal-bal-label">
        <span id="wal-bal-label" class="wal-bal__label"><Icon name="wallet" :size="18" />موجودی کیف پول</span>
        <b class="wal-bal__amount">{{ formatToman(fx.balance) }} <span>تومان</span></b>
        <span class="wal-bal__note">در پرداخت سبد، اول از کیف پول کم می‌شود و باقی از درگاه.</span>
      </section>

      <section class="wal-card" aria-labelledby="wal-topup-title">
        <h2 id="wal-topup-title" class="wal__h2">شارژ کیف پول</h2>
        <SegmentedControl v-model:value="preset" :options="amounts" label="مبلغ شارژ" @change="onPreset" />
        <TextField
          :value="amount"
          label="مبلغ دلخواه"
          suffix="تومان"
          :help="tooLow ? undefined : fx.topUp.help"
          :error="tooLow ? fx.topUp.help : undefined"
          :input-props="{ inputmode: 'numeric' }"
          @update:value="onAmount"
        />
        <Button variant="primary" size="lg" block icon="wallet" :loading="paying" :disabled="tooLow" @click="pay">پرداخت و شارژ</Button>
      </section>
    </div>

    <Notice tone="info" title="برگشت وجه">اگر سفارشی انجام نشود، مبلغ آن به همین کیف پول برمی‌گردد و در خرید بعدی قابل استفاده است.</Notice>

    <section class="wal-tx" aria-labelledby="wal-tx-title">
      <div class="wal-tx__head">
        <h2 id="wal-tx-title" class="wal__h2">تراکنش‌ها</h2>
        <Tabs v-if="isDesktop" v-model:active="kindIndex" :items="fx.kinds.map((k) => k.label)" />
        <Select v-else v-model:value="kind" size="sm" :options="fx.kinds" aria-label="نوع تراکنش" />
      </div>

      <DataTable v-if="isDesktop" :columns="cols" :rows="rows" row-key="ref" label="تراکنش‌های کیف پول" />
      <ul v-else class="wal-list">
        <li v-for="t in rows" :key="t.ref" class="wal-row">
          <span class="wal-row__icon" :class="`wal-row__icon--${t.kind}`"><Icon :name="t.icon" :size="18" /></span>
          <div class="wal-row__text">
            <b>{{ t.title }}</b>
            <span>{{ t.date }}</span>
            <!-- D34: the reference, like the desktop table's «شماره پیگیری» -->
            <bdi dir="ltr" class="bx-id wal-row__ref">{{ t.ref }}</bdi>
          </div>
          <b dir="ltr" class="wal-row__amount" :class="`wal-row__amount--${t.kind}`">{{ t.amount }}</b>
        </li>
      </ul>
      <NoResults v-if="!rows.length" @clear="kind = 'all'" />

      <div class="wal-tx__pages">
        <!-- DS-07: mobile appends the next page (API: GET /wallet/transactions?page=page+1) -->
        <Pagination v-if="isDesktop" v-model:page="page" :pages="fx.pages" />
        <Button v-else-if="page < fx.pages" variant="secondary" @click="notConnected('WalletPage:more (account)')">نمایش بیشتر</Button>
      </div>
    </section>
  </main>
  <PageState v-else :state="screen" :empty="{ title: 'هنوز تراکنشی ندارید' }" @retry="retry" />
</template>

<style scoped>
.wal__title { font-size: 24px; line-height: 36px; font-weight: 900; }
.wal__h2 { font-size: 18px; line-height: 28px; font-weight: 800; }
.wal__top { display: contents; }

.wal-bal { display: flex; flex-direction: column; gap: 6px; padding: 18px; background: var(--brand-soft); border-radius: 24px; }
.wal-bal__label { display: flex; align-items: center; gap: var(--space-2); font-size: 13px; line-height: 20px; font-weight: 700; color: var(--brand-fg); }
.wal-bal__amount { font-size: 30px; line-height: 44px; font-weight: 900; }
.wal-bal__amount span { font-size: 14px; font-weight: 500; color: var(--fg-2); }
.wal-bal__note { font-size: 12px; line-height: 20px; color: var(--fg-2); }

.wal-card { display: flex; flex-direction: column; gap: 14px; padding: var(--space-4); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-lg); }

.wal-tx { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }
.wal-tx__head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.wal-tx__pages { display: flex; justify-content: center; }

.wal-list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-lg); overflow: hidden; }
.wal-row { display: flex; align-items: center; gap: var(--space-3); padding: 14px 16px; border-bottom: 1px solid var(--line); }
.wal-row__icon { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; flex: none; }
.wal-row__icon--in { background: var(--ok-soft); color: var(--ok); }
.wal-row__icon--out { background: var(--surface-2); color: var(--fg-2); }
.wal-row__text { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
.wal-row__text b { font-size: 14px; line-height: 22px; font-weight: 700; }
.wal-row__text span { font-size: 12px; line-height: 18px; color: var(--fg-3); }
.wal-row__ref { align-self: flex-start; font-size: 12px; line-height: 18px; color: var(--fg-3); }
.wal-row__amount { font-size: 14px; font-weight: 800; white-space: nowrap; }
.wal-row__amount--in { color: var(--ok); }
.wal-row__amount--out { color: var(--fg); }

@media (min-width: 1200px) {
  .wal__top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: var(--space-4); align-items: stretch; }
  .wal-bal { justify-content: center; padding: var(--space-6); }
  .wal-bal__amount { font-size: 36px; line-height: 52px; }
  .wal-bal__amount span { font-size: 15px; }
  .wal-bal__note { font-size: 13px; line-height: 22px; }
  .wal-card { padding: var(--space-5); border-radius: 24px; }
  .wal-tx { gap: var(--space-5); }
  .wal-tx__head { gap: var(--space-3); }
}
</style>
