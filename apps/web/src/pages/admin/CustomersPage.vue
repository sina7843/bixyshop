<script setup lang="ts">
// s5-admin-customers (A07): customer list with the open customer's detail (side card on desktop, bottom sheet on mobile).
import { computed, ref, watch } from 'vue'
import type { KycLevelConfig } from '@bixyshop/shared'
import { irrToToman, levelLabel } from '@/lib/kyc'
import { formatToman } from '@/lib/format'
import { BottomSheet, Button, ConfirmDialog, DataTable, EmptyState, FilterBar, FulfillmentChip, KeyValueList, Notice, Pagination, PaymentChip, Skeleton, StatusChip, VerificationChip } from '@/ds'
import type { FilterChip } from '@/ds/FilterBar.vue'
import PageState from '@/components/PageState.vue'
import { fixturesOn, useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected } from '@/lib/toast'
import { ApiError, api, errorMessage } from '@/lib/api'
import { toman } from '@/lib/orders'
import { canCustomer } from '@/lib/session'
import { useRoute } from 'vue-router'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-customers').default>('s5-admin-customers')

const route = useRoute()
const board = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))

// API: GET /admin/customers?chips&query&page — the list is filtered and paged by the server.
const query = ref('')
const page = ref(1)
const chips = ref<FilterChip[]>([])
// API: GET /admin/customers/:phone — detail of the open customer; the fixture holds the board's open customer only.
const openPhone = ref<string | null>(null)
const sheetOpen = ref(true)
// The board opens with the sheet already shown; focus moves into it only when the user opens it.
const userOpened = ref(false)

watch(
  board,
  (b) => {
    if (!b || !fx.value) return
    chips.value = b.chips.map((c) => ({ ...c }))
    page.value = fx.value.page
    // C2: «پرونده مشتری» opens this page for one customer (?phone=…).
    openPhone.value = typeof route.query.phone === 'string' ? route.query.phone : fx.value.selected.phone
  },
  { immediate: true },
)

// S-10: without fixtures (production, ?fixture=off) the list is the real GET /api/admin/users. That endpoint returns
// name, phone (masked unless canOnCustomer 'fullPhone'), status and sign-up date; level, account total and
// (with «مالی») the wallet balance. Staff accounts are not customers and are left out.
interface AdminCustomersResponse { levels: KycLevelConfig[]; customers: { id: string; phone: string; displayName: string | null; status: 'active' | 'blocked'; createdAt: string; kycLevel: number; accountTotalIrr: string; walletBalanceIrr: string | null }[] }
type LiveRow = { id: string; name: string; phone: string; status: 'active' | 'blocked'; created: string; level: string; wallet: string; cap: string }
const liveColumns = [
  { key: 'name', label: 'مشتری' },
  { key: 'phone', label: 'موبایل', ltr: true },
  { key: 'status', label: 'وضعیت' },
  { key: 'created', label: 'عضویت' },
  { key: 'level', label: 'احراز' },
  { key: 'wallet', label: 'کیف پول' },
  { key: 'cap', label: 'مجموع خرید از سقف حساب' },
]
async function fetchLive(): Promise<LiveRow[]> {
  // BIXY-04: GET /api/admin/customers (`view`, staff left out by the server) adds the KYC level and the account
  // total since sign-up (D5). QA-10: the balance is null (shown as «—») without «مالی».
  const r = await api<AdminCustomersResponse>('/api/admin/customers')
  return r.customers.map((u) => ({
    id: u.id,
    name: u.displayName || '—',
    phone: u.phone,
    status: u.status,
    created: new Date(u.createdAt).toLocaleDateString('fa-IR-u-ca-persian', { dateStyle: 'medium' }),
    level: levelLabel(r.levels, u.kycLevel),
    wallet: u.walletBalanceIrr === null ? '—' : `${formatToman(toman(u.walletBalanceIrr))} تومان`,
    cap: `${formatToman(irrToToman(u.accountTotalIrr) ?? '0')} تومان`,
  }))
}
// ST-01: the live list has the same loading / empty / error states (15 s timeout) as every screen.
const { data: live, state: liveState, error: liveError, retry: loadLive } = useScreen<LiveRow[]>('admin-customers-live', {
  load: fixturesOn || !canCustomer('view') ? undefined : fetchLive,
  isEmpty: (rows) => !rows.length,
})

function openCustomer(phone: string) {
  openPhone.value = phone
  userOpened.value = true
  sheetOpen.value = true
}
// C14 (F-11): wallet actions need canOnCustomer 'wallet' (finance), level actions 'level' (verification).
const canWallet = computed(() => canCustomer('wallet'))
const canLevel = computed(() => canCustomer('level'))
// D8: only staff with «مالی» see it; it opens the wallet page's adjustment form for this customer, whose submit
// goes through ConfirmDialog «اصلاح کیف پول».
const adjustTo = (phone: string) => ({ name: 'admin-wallet', query: { adjust: phone } })
function changeLevel() {
  // API: PATCH /admin/customers/:phone/level { level, reason } — opens the level form (not drawn on this board).
  notConnected('CustomersPage:changeLevel')
}
// DS-12: blocking runs only after the confirm dialog.
const blockAsk = ref(false)
function blockAccount() {
  blockAsk.value = true
}
function confirmBlock() {
  blockAsk.value = false
  // API: POST /admin/customers/:phone/block
  notConnected('CustomersPage:blockAccount')
}
</script>

<template>
  <main v-if="fx && board" class="adm-page cus">
    <template v-if="isDesktop">
      <div class="cus__head">
        <h1 class="cus__h1">مشتریان</h1>
        <p class="cus__lead">ورود فقط با موبایل و کد یک‌بارمصرف است؛ سطح احراز فقط برای سقف خرید مهم است.</p>
      </div>

      <div class="cus__grid">
        <section class="cus__card" aria-label="فهرست مشتریان">
          <FilterBar v-model:chips="chips" v-model:query="query" search="موبایل، نام یا شماره سفارش" />
          <div class="cus__scroll" tabindex="0" role="region" aria-label="جدول مشتریان، با اسکرول افقی">
            <table class="cus__table">
              <thead>
                <tr>
                  <th class="cus__th cus__th--first" scope="col">مشتری</th>
                  <th class="cus__th" scope="col">احراز</th>
                  <th class="cus__th" scope="col">مجموع خرید از سقف حساب</th>
                  <th class="cus__th" scope="col">کیف پول</th>
                  <th class="cus__th cus__th--last" scope="col">آخرین خرید</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in fx.rows" :key="r.phone" :class="{ 'is-sel': r.phone === openPhone }">
                  <td class="cus__td">
                    <button type="button" class="cus__name" :aria-pressed="r.phone === openPhone" @click="openCustomer(r.phone)">{{ r.name }}</button>
                    <div><bdi class="bx-id cus__phone">{{ r.phone }}</bdi></div>
                  </td>
                  <td class="cus__td"><VerificationChip :status="r.ver" size="sm" /></td>
                  <td class="cus__td cus__td--spent">
                    <div class="cus__bar cus__bar--cell"><div :class="{ 'is-near': r.near }" :style="{ width: r.pct }" /></div>
                    <span class="cus__spent">{{ r.spent }}<b v-if="r.near" class="cus__near">، نزدیک سقف</b></span>
                  </td>
                  <td class="cus__td cus__td--wallet">{{ r.wallet }}</td>
                  <td class="cus__td cus__td--last">{{ r.last }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="cus__pages">
            <Pagination v-model:page="page" :pages="fx.pages" />
          </div>
        </section>

        <aside class="cus__card" aria-label="جزئیات مشتری">
          <div class="cus__who">
            <span class="cus__avatar" aria-hidden="true">{{ fx.selected.initial }}</span>
            <div class="cus__who-text">
              <b class="cus__who-name">{{ fx.selected.name }}</b>
              <bdi class="bx-id cus__who-phone">{{ fx.selected.phone }}</bdi>
            </div>
            <VerificationChip :status="fx.selected.ver" size="sm" />
          </div>
          <KeyValueList @copy="copied" :items="fx.selected.detail" />
          <div class="cus__cap">
            <div class="cus__cap-row"><span class="cus__cap-label">مجموع خرید حساب</span><b>{{ board.spentTotal }}</b></div>
            <div class="cus__bar cus__bar--cap"><div :style="{ width: fx.selected.pct }" /></div>
            <span class="cus__cap-note">{{ fx.selected.capNote }}</span>
          </div>
          <div class="cus__orders">
            <b class="cus__orders-title">سفارش‌های اخیر</b>
            <RouterLink v-for="o in fx.selected.orders" :key="o.id" class="cus__order" :to="{ name: 'admin-order', params: { orderId: o.id } }">
              <bdi class="bx-id cus__order-id">#{{ o.id }}</bdi>
              <span class="cus__order-date">{{ o.date }}</span>
              <FulfillmentChip v-if="o.ful" :status="o.ful" size="sm" />
              <PaymentChip v-else status="pending" size="sm" />
            </RouterLink>
          </div>
          <div class="cus__actions">
            <Button v-if="canWallet" variant="secondary" size="sm" icon="wallet" :to="adjustTo(fx.selected.phone)">اصلاح کیف پول</Button>
            <Button variant="secondary" size="sm" icon="shield" :disabled="!canLevel" disabled-reason="تغییر سطح فقط با دسترسی «بررسی احراز» است." @click="changeLevel">تغییر سطح</Button>
          </div>
          <Button variant="ghost" size="sm" icon="lock" @click="blockAccount">مسدود کردن حساب</Button>
          <span class="cus__note">هر اصلاح دستی با دلیل و نام شما در تاریخچه حساب ثبت می‌شود.</span>
        </aside>
      </div>
    </template>

    <template v-else>
      <h1 class="cus__h1">مشتریان</h1>
      <FilterBar v-model:chips="chips" v-model:query="query" search="موبایل، نام یا سفارش" />
      <button v-for="r in fx.rows" :key="r.phone" type="button" class="cus__item" @click="openCustomer(r.phone)">
        <span class="cus__item-top">
          <span class="cus__item-who"><b class="cus__item-name">{{ r.name }}</b><bdi class="bx-id cus__item-phone">{{ r.phone }}</bdi></span>
          <VerificationChip :status="r.ver" size="sm" />
        </span>
        <span class="cus__bar"><span :class="{ 'is-near': r.near }" :style="{ width: r.pct }" /></span>
        <span class="cus__item-meta"><span>خرید: {{ r.spent }}<b v-if="r.near" class="cus__near">، نزدیک سقف</b></span><span>کیف پول: {{ r.wallet }}</span></span>
      </button>

      <div v-if="sheetOpen" class="cus__scrim" @click.self="sheetOpen = false">
        <BottomSheet v-model:open="sheetOpen" :title="fx.selected.name" :auto-focus="userOpened">
          <div class="cus__sheet">
            <div class="cus__sheet-who">
              <bdi class="bx-id cus__sheet-phone">{{ fx.selected.phone }}</bdi>
              <VerificationChip :status="fx.selected.ver" size="sm" />
            </div>
            <div class="cus__cap">
              <div class="cus__cap-row"><span class="cus__cap-label">مجموع خرید حساب</span><b>{{ board.spentTotal }}</b></div>
              <div class="cus__bar cus__bar--cap"><div :style="{ width: fx.selected.pct }" /></div>
            </div>
            <KeyValueList @copy="copied" :items="fx.selected.detail" />
            <div class="cus__actions">
              <Button variant="secondary" size="md" icon="receipt" :to="{ name: 'admin-orders', query: { customer: fx.selected.phone } }">سفارش‌ها</Button>
              <Button v-if="canWallet" variant="secondary" size="md" icon="wallet" :to="adjustTo(fx.selected.phone)">اصلاح کیف پول</Button>
              <Button variant="secondary" size="md" icon="shield" :disabled="!canLevel" disabled-reason="تغییر سطح فقط با دسترسی «بررسی احراز» است." @click="changeLevel">تغییر سطح</Button>
              <Button variant="ghost" size="md" icon="lock" @click="blockAccount">مسدود کردن</Button>
            </div>
            <span class="cus__note">هر اصلاح دستی با دلیل و نام شما ثبت می‌شود.</span>
          </div>
        </BottomSheet>
      </div>
    </template>
    <ConfirmDialog v-if="blockAsk" title="حساب مسدود شود؟" confirm-label="مسدود کردن" danger @cancel="blockAsk = false" @confirm="confirmBlock">
      مشتری تا رفع مسدودی نمی‌تواند وارد شود.
    </ConfirmDialog>
  </main>
  <!-- S-10: live list (no fixtures). -->
  <main v-else-if="!fixturesOn && liveState !== 'unavailable'" class="adm-page cus">
    <h1 class="cus__h1">مشتریان</h1>
    <Notice v-if="liveState === 'error'" tone="err" title="بارگذاری نشد">
      {{ liveError instanceof ApiError ? errorMessage(liveError) : 'اتصال را بررسی کنید و دوباره امتحان کنید.' }}
      <template #action><Button variant="secondary" size="sm" icon="refresh" @click="loadLive">تلاش دوباره</Button></template>
    </Notice>
    <div v-else-if="liveState === 'loading' || !live" class="cus__live-wait" aria-busy="true"><Skeleton :height="48" /><Skeleton :height="48" /><Skeleton :height="48" /></div>
    <EmptyState v-else-if="liveState === 'empty'" title="هنوز موردی ثبت نشده" />
    <DataTable v-else :columns="liveColumns" :rows="live" row-key="id" label="فهرست مشتریان">
      <template #cell-phone="{ value }"><bdi class="bx-id" dir="ltr">{{ value }}</bdi></template>
      <template #cell-status="{ value }">
        <StatusChip :tone="value === 'active' ? 'ok' : 'err'" size="sm">{{ value === 'active' ? 'فعال' : 'مسدود' }}</StatusChip>
      </template>
    </DataTable>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.cus__live-wait { display: flex; flex-direction: column; gap: var(--space-2); }
.cus__h1 {
  margin: 0;
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}

/* shared */
.cus__bar {
  display: flex;
  height: 6px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}
.cus__bar > * {
  background: var(--brand);
}
.cus__bar > .is-near {
  background: var(--warn);
}
/* D30: near-cap is never colour-only; the bar's warn colour comes with this text */
.cus__near {
  font-weight: 700;
  color: var(--warn);
}
.cus__bar--cell {
  margin-bottom: 4px;
}
.cus__bar--cap {
  height: 8px;
  background: var(--surface);
}
.cus__cap {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  background: var(--surface-2);
  border-radius: 14px;
}
.cus__cap-row {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
}
.cus__cap-label {
  color: var(--fg-2);
}
.cus__cap-note {
  font-size: 11.5px;
  color: var(--fg-3);
}
.cus__actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.cus__note {
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg-3);
}

/* mobile list */
.cus__item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  color: var(--fg);
  font: inherit;
  letter-spacing: inherit;
  word-spacing: inherit;
  text-rendering: inherit;
  text-align: start;
  cursor: pointer;
}
.cus__item-top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cus__item-who {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.cus__item-name {
  font-size: 14px;
  line-height: 22px;
  font-weight: 800;
}
.cus__item-phone {
  font-size: 12px;
  color: var(--fg-3);
  text-align: end; /* LTR phone/code block: the visual right */
}
.cus__item-meta {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--fg-2);
}

/* mobile sheet */
.cus__scrim {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  background: var(--overlay);
}
.cus__sheet {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cus__sheet-who {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cus__sheet-phone {
  flex-grow: 1;
  font-size: 13px;
  color: var(--fg-2);
  text-align: end; /* LTR phone/code block: the visual right */
}

/* desktop */
.cus__head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cus__lead {
  margin: 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.cus__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: start;
}
.cus__card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.cus__scroll {
  overflow-x: auto;
}
.cus__table {
  width: 100%;
  min-width: 640px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
  line-height: 20px;
}
.cus__th {
  text-align: start;
  padding: 8px 12px;
  background: var(--surface-2);
  color: var(--fg-2);
  font-size: 12px;
  font-weight: 800;
}
.cus__th--first {
  border-radius: 0 10px 10px 0;
}
.cus__th--last {
  border-radius: 10px 0 0 10px;
}
.cus__td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
}
tr.is-sel {
  background: var(--brand-soft);
}
.cus__td--spent {
  min-width: 170px;
}
.cus__td--wallet {
  font-weight: 700;
}
.cus__td--last {
  color: var(--fg-2);
}
.cus__name {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  word-spacing: inherit;
  text-rendering: inherit;
  font-weight: 800;
  cursor: pointer;
}
.cus__phone {
  font-size: 12px;
  color: var(--fg-3);
}
.cus__spent {
  font-size: 12px;
  color: var(--fg-2);
}
.cus__pages {
  display: flex;
  justify-content: center;
}
.cus__who {
  display: flex;
  align-items: center;
  gap: 10px;
}
.cus__avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand-fg);
  display: grid;
  place-items: center;
  flex: none;
  font-weight: 900;
}
.cus__who-text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
}
.cus__who-name {
  font-size: 15px;
  line-height: 24px;
  font-weight: 900;
}
.cus__who-phone {
  font-size: 12.5px;
  color: var(--fg-3);
  text-align: end; /* LTR phone/code block: the visual right */
}
.cus__orders {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cus__orders-title {
  font-size: 13px;
  font-weight: 800;
}
.cus__order {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid var(--line);
  color: var(--fg);
  text-decoration: none;
  font-size: 12.5px;
}
.cus__order-id {
  font-weight: 800;
  color: var(--brand-fg);
}
.cus__order-date {
  flex-grow: 1;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  .cus__h1 {
    font-size: 24px;
    line-height: 36px;
  }
}
</style>
