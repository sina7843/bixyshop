<script lang="ts">
import type { DeliveryAccountItem, DeliveryFulfillmentStatus, DeliveryPaymentStatus } from '@/ds/DeliveryRow.vue'

export interface DeliveryRowItem {
  index: number
  pkg: string
  game: string
  /** row amount in toman (refund confirm, DS-12) */
  price?: number
  account: DeliveryAccountItem[]
  payment: DeliveryPaymentStatus
  fulfillment: DeliveryFulfillmentStatus | null
  updated: string
  /** V-04: the signed-in staff is the row's assignee (server-computed). */
  mine?: boolean
  /** V-04: the row has a «رمز» field; the API sends it masked («••••••»). */
  secret?: boolean
}
</script>

<script setup lang="ts">
// s5-admin-order-detail (A02, A11): one order with its rows, per-row actions, payment, internal note and history.
import { computed, nextTick, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { Button, ConfirmDialog, DeliveryRow, FulfillmentChip, Icon, IconButton, KeyValueList, OrderSummary, PaymentChip, ProgressSteps } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { faDigits, formatToman } from '@/lib/format'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected, toast } from '@/lib/toast'
import { can } from '@/lib/session'
import { DEFAULT_LEVELS, levelName } from '@bixyshop/shared'
import { api, errorMessage } from '@/lib/api'
import { accountOf, adminOrder, faWhen, lineChip, orderChip, paymentChip, rowAction, toman, LINE_STATUS_FA, ORDER_STATUS_FA } from '@/lib/orders'

type Fixture = typeof import('@/fixtures/screens/s5-admin-order-detail').default
type Screen = Omit<Fixture, 'loginRow' | 'split'> & { loginRow?: DeliveryRowItem; split?: Fixture['split']; live?: { ref: string; staff: { id: string; name: string }[]; status: string; held: string | null } }

const HOLD_FA: Record<string, string> = { dispute: 'اعتراض بانکی', payer_mismatch: 'کارت پرداخت‌کننده‌ی دیگر', wallet_risk: 'بررسی کیف پول مشتری' }
const route = useRoute()
// BIXY-05 loader: the order with its rows (= fulfilment jobs), payments and history; identifiers only with `fulfil`.
async function load(): Promise<Screen> {
  const ref = String(route.params.orderId ?? '')
  const d = await adminOrder(ref)
  const o = d.order
  const staffList = can('assign') ? (await api<{ staff: { id: string; name: string }[] }>('/api/admin/fulfillment/staff')).staff : []
  const who = (id: string | null | undefined) => (!id ? '' : id === d.me ? 'شما' : (d.names[id] ?? 'همکار'))
  return {
    number: `#${o.number}`,
    payment: paymentChip(o.status, o.payments),
    fulfillment: orderChip(o.lines),
    placedAt: faWhen(o.createdAt),
    customer: [
      { label: 'موبایل', value: d.customer.phone, ltr: true, copy: true },
      { label: 'سطح احراز', value: `${levelName(DEFAULT_LEVELS, d.customer.level)} (لازم برای این سفارش: ${levelName(DEFAULT_LEVELS, o.requiredLevel)})` },
      { label: 'سفارش‌های پرداخت‌شده', value: `${faDigits(d.customer.paidOrders)} سفارش` },
      { label: 'وضعیت سفارش', value: ORDER_STATUS_FA[o.status] + (o.holdReason ? ` (توقف: ${HOLD_FA[o.holdReason] ?? o.holdReason})` : '') },
    ],
    rows: o.lines.map((l) => ({
      index: l.lineNo,
      pkg: l.label,
      game: l.gameName,
      price: toman(l.lineTotalIrr),
      account: accountOf(l),
      payment: paymentChip(o.status, o.payments),
      fulfillment: lineChip(l.status),
      updated: [LINE_STATUS_FA[l.status], faWhen(l.updatedAt), who(l.assigneeId), l.overdue ? 'دیرتر از زمان اعلام‌شده' : '', l.lastError ?? ''].filter(Boolean).join('، '),
      mine: l.assigneeId === d.me,
    })),
    lines: o.lines.map((l) => ({ label: `${l.label} ${l.gameName}${l.quantity > 1 ? ` × ${faDigits(l.quantity)}` : ''}`, value: toman(l.lineTotalIrr) })),
    total: toman(o.totalIrr),
    colleagues: staffList.map((x) => x.name),
    note: { text: '', by: '' },
    history: o.events.map((e, i, all) => ({ title: e.titleFa, note: [faWhen(e.at), who(e.actorUserId), e.note ?? ''].filter(Boolean).join('، '), state: i === all.length - 1 ? 'current' : 'done' })),
    live: { ref, staff: staffList, status: o.status, held: o.holdReason },
  } as unknown as Screen
}
const { data: fx, state: screen, retry } = useScreen<Screen>('s5-admin-order-detail', { load })
const live = computed(() => fx.value?.live ?? null)

// V-04: `?state=login` adds a login-delivery row (staging review state).
const rows = computed(() => (!fx.value ? [] : route.query.state === 'login' && fx.value.loginRow ? [...fx.value.rows, fx.value.loginRow] : fx.value.rows))
function revealSecret(row: number) {
  // API: POST /admin/orders/:orderId/rows/:row/secret — only the assignee, only while «در حال انجام»; audited (who, when, row).
  notConnected('OrderDetailPage:نمایش رمز')
}

// Key of the action waiting for the server, e.g. "done-2". Results come from the API, never faked here.
const busy = ref<string | null>(null)
// C2: the customer's phone (the «موبایل» row) carries the context to tickets and the customer file.
const customerPhone = computed(() => String(fx.value?.customer.find((i) => i.label === 'موبایل')?.value ?? ''))

// A disputed order is paid back by the bank: no wallet refund (the server refuses it too).
const canRefund = computed(() => live.value?.held !== 'dispute')
// DS-12: a row refund runs only after the confirm dialog.
const refundRow = ref<DeliveryRowItem | null>(null)
function confirmRefund() {
  if (refundRow.value) act('refund', refundRow.value.index)
  refundRow.value = null
}

// D14: a taken row can get another assignee or go back to the queue (permission «تغییر مسئول»), each after ConfirmDialog.
const canAssign = computed(() => can('assign'))
const moveRow = ref<{ kind: 'reassign' | 'unassign'; row: DeliveryRowItem } | null>(null)
function confirmMove(reason?: string) {
  if (moveRow.value) act(moveRow.value.kind, moveRow.value.row.index, reason)
  moveRow.value = null
}

// F-UI-07: mobile «⋮» opens a sheet with the desktop tools and every row action; the irreversible ones still go
// through the same ConfirmDialogs (DS-12, D14). Review: ?fixture=design&open=actions (below 1200px).
const router = useRouter()
const menuOpen = ref(fixturesOn && route.query.open === 'actions')
const actionRows = computed(() => rows.value.filter((r) => r.fulfillment === 'progress' || r.fulfillment === 'queue'))
async function fromMenu(run: () => void) {
  menuOpen.value = false
  await nextTick()
  run()
}

const DONE_TOAST: Record<string, string> = { done: 'انجام ردیف ثبت شد', followup: 'ردیف نیازمند پیگیری شد', refund: 'درخواست برگشت وجه برای تأیید مالی رفت', assign: 'ردیف برداشته شد', reassign: 'مسئول ردیف عوض شد', unassign: 'ردیف به صف برگشت' }
async function act(action: 'done' | 'followup' | 'refund' | 'assign' | 'reassign' | 'unassign', row: number, reason?: string) {
  if (!live.value) {
    busy.value = `${action}-${row}`
    return notConnected('OrderDetailPage:act')
  }
  busy.value = `${action}-${row}`
  try {
    // The server checks permission, row state, KYC and holds for each action.
    if (action === 'done') await rowAction(live.value.ref, row, 'done', {})
    else if (action === 'followup') await rowAction(live.value.ref, row, 'followup', { reason: 'نیازمند پیگیری (ثبت همکار)' })
    else if (action === 'refund') await rowAction(live.value.ref, row, 'refund', { reason: 'برگشت وجه به درخواست همکار' })
    else if (action === 'assign') await rowAction(live.value.ref, row, 'claim')
    else if (action === 'unassign') await rowAction(live.value.ref, row, 'unassign', { reason: reason ?? '' })
    else {
      const to = live.value.staff.find((x) => x.name === reason)
      if (!to) throw new Error('no colleague')
      await rowAction(live.value.ref, row, 'assign', { staffId: to.id })
    }
    toast(DONE_TOAST[action] ?? 'انجام شد')
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <main v-if="fx" class="adm-page od">
    <RouterLink v-if="isDesktop" class="od-back" :to="{ name: 'admin-orders' }"><Icon name="chevron-right" :size="18" />سفارش‌ها</RouterLink>

    <div class="od-head">
      <div class="od-title">
        <IconButton v-if="!isDesktop" icon="chevron-right" label="بازگشت" variant="ghost" :to="{ name: 'admin-orders' }" />
        <h1>سفارش <bdi class="bx-id">{{ fx.number }}</bdi></h1>
        <template v-if="isDesktop">
          <PaymentChip :status="fx.payment" />
          <FulfillmentChip v-if="fx.fulfillment" :status="fx.fulfillment" />
          <span class="od-date">ثبت: {{ fx.placedAt }}</span>
        </template>
        <IconButton @click="menuOpen = true" v-else icon="dots" label="اقدام‌های بیشتر" variant="ghost" />
      </div>
      <div v-if="isDesktop" class="od-tools">
        <Button variant="ghost" size="sm" icon="chat" :to="{ name: 'admin-tickets', query: { customer: customerPhone } }">پیام به مشتری</Button>
        <!-- API: POST /admin/orders/:orderId/notes -->
        <Button variant="secondary" size="sm" icon="edit" :loading="busy === 'note'" @click="busy = 'note'">یادداشت داخلی</Button>
      </div>
    </div>

    <div v-if="!isDesktop" class="od-chips">
      <PaymentChip :status="fx.payment" size="sm" />
      <FulfillmentChip v-if="fx.fulfillment" :status="fx.fulfillment" size="sm" />
      <span class="od-date">{{ fx.placedAt }}</span>
    </div>

    <div class="od-grid">
      <div class="od-col od-col--main">
        <h2 class="od-h2 od-rows-title">ردیف‌ها ({{ faDigits(rows.length) }})</h2>

        <div v-for="r in rows" :key="r.index" class="od-row" :class="{ 'od-row--current': r.fulfillment === 'progress' }">
          <DeliveryRow :index="r.index" :of="rows.length" :pkg="r.pkg" :game="r.game" :account="r.account" :payment="r.payment" :fulfillment="r.fulfillment" :updated="r.updated" />
          <div v-if="r.fulfillment === 'progress'" class="od-actions">
            <Button class="od-actions__wide" variant="primary" :size="isDesktop ? 'sm' : 'md'" :block="!isDesktop" icon="check" :loading="busy === `done-${r.index}`" @click="act('done', r.index)">ثبت انجام ردیف {{ faDigits(r.index) }}</Button>
            <Button variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="alert" :loading="busy === `followup-${r.index}`" @click="act('followup', r.index)">نیازمند پیگیری</Button>
            <Button v-if="canRefund" variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="refresh" :loading="busy === `refund-${r.index}`" @click="refundRow = r">{{ isDesktop ? 'برگشت وجه این ردیف' : 'برگشت وجه' }}</Button>
            <template v-if="canAssign">
              <Button variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="user" :loading="busy === `reassign-${r.index}`" @click="moveRow = { kind: 'reassign', row: r }">تغییر مسئول</Button>
              <Button variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="layers" :loading="busy === `unassign-${r.index}`" @click="moveRow = { kind: 'unassign', row: r }">برگشت به صف</Button>
            </template>
            <Button v-if="r.secret && r.mine" variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="eye" @click="revealSecret(r.index)">نمایش رمز</Button>
          </div>
          <div v-else-if="r.fulfillment === 'queue'" class="od-actions">
            <Button variant="secondary" :size="isDesktop ? 'sm' : 'md'" icon="user" :loading="busy === `assign-${r.index}`" @click="act('assign', r.index)">{{ isDesktop ? 'تخصیص به همکار' : 'تخصیص' }}</Button>
            <Button v-if="canRefund" variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="refresh" :loading="busy === `refund-${r.index}`" @click="refundRow = r">{{ isDesktop ? 'برگشت وجه این ردیف' : 'برگشت وجه' }}</Button>
          </div>
        </div>

        <section class="od-card od-history">
          <h2 class="od-h2">تاریخچه</h2>
          <ProgressSteps :steps="fx.history" />
        </section>
      </div>

      <div class="od-col od-col--side">
        <section class="od-card od-customer">
          <div class="od-card__head">
            <h2 class="od-h2">مشتری</h2>
            <RouterLink class="od-profile" :to="{ name: 'admin-customers', query: { phone: customerPhone } }">{{ isDesktop ? 'پرونده مشتری' : 'پرونده' }}</RouterLink>
          </div>
          <KeyValueList @copy="copied" :items="fx.customer" />
        </section>

        <OrderSummary class="od-summary" title="پرداخت" :lines="fx.lines" :total="fx.total" :total-label="live && fx.payment !== 'confirmed' ? 'مبلغ سفارش' : 'پرداخت‌شده'" :split="fx.split" />

        <section v-if="fx.note.text" class="od-note">
          <b class="od-note__title"><Icon name="edit" :size="18" />یادداشت داخلی</b>
          <p>{{ fx.note.text }} <span>{{ fx.note.by }}</span></p>
          <span v-if="isDesktop" class="od-note__hint">مشتری یادداشت داخلی را نمی‌بیند.</span>
        </section>
      </div>
    </div>
    <!-- DESIGN REVIEW NEEDED: F-UI-07 -->
    <FormDialog v-if="menuOpen" :title="`اقدام‌های سفارش ${fx.number}`" @close="menuOpen = false">
      <div class="od-menu">
        <Button variant="ghost" block icon="chat" @click="fromMenu(() => router.push({ name: 'admin-tickets', query: { customer: customerPhone } }))">پیام به مشتری</Button>
        <Button variant="ghost" block icon="edit" @click="fromMenu(() => (busy = 'note'))">یادداشت داخلی</Button>
        <section v-for="r in actionRows" :key="r.index" class="od-menu__group" :aria-label="`ردیف ${r.index}، ${r.pkg}`">
          <h3 class="od-menu__h">ردیف <bdi class="bx-id">{{ r.index }}</bdi>، {{ r.pkg }}</h3>
          <template v-if="r.fulfillment === 'progress'">
            <Button variant="ghost" block icon="check" @click="fromMenu(() => act('done', r.index))">ثبت انجام ردیف {{ faDigits(r.index) }}</Button>
            <Button variant="ghost" block icon="alert" @click="fromMenu(() => act('followup', r.index))">نیازمند پیگیری</Button>
            <template v-if="canAssign">
              <Button variant="ghost" block icon="user" @click="fromMenu(() => (moveRow = { kind: 'reassign', row: r }))">تغییر مسئول</Button>
              <Button variant="ghost" block icon="layers" @click="fromMenu(() => (moveRow = { kind: 'unassign', row: r }))">برگشت به صف</Button>
            </template>
            <Button v-if="r.secret && r.mine" variant="ghost" block icon="eye" @click="fromMenu(() => revealSecret(r.index))">نمایش رمز</Button>
          </template>
          <Button v-else variant="ghost" block icon="user" @click="fromMenu(() => act('assign', r.index))">تخصیص به همکار</Button>
          <Button v-if="canRefund" variant="ghost" block icon="refresh" @click="fromMenu(() => (refundRow = r))">برگشت وجه این ردیف</Button>
        </section>
      </div>
    </FormDialog>
    <ConfirmDialog v-if="refundRow" title="برگشت وجه این ردیف؟" confirm-label="برگشت وجه" danger @cancel="refundRow = null" @confirm="confirmRefund">
      مبلغ {{ formatToman(refundRow.price ?? 0) }} تومان به کیف پول مشتری برمی‌گردد. این کار برگشت‌پذیر نیست.
    </ConfirmDialog>
    <ConfirmDialog v-if="moveRow?.kind === 'reassign'" v-slot="{ reason }" title="تغییر مسئول؟" confirm-label="تغییر مسئول" require-reason reason-label="همکار" :reason-options="[...fx.colleagues]" @cancel="moveRow = null" @confirm="confirmMove">
      این ردیف به {{ reason || 'همکار انتخاب‌شده' }} سپرده می‌شود.
    </ConfirmDialog>
    <ConfirmDialog v-else-if="moveRow" title="برگشت به صف؟" confirm-label="برگشت به صف" require-reason @cancel="moveRow = null" @confirm="confirmMove">
      علت را بنویسید. ردیف دوباره بدون مسئول می‌شود.
    </ConfirmDialog>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
/* Mobile: one column in the board's order (customer, rows, payment, note, history); the grid wrappers dissolve. */
.od-grid,
.od-col { display: contents; }
.od-customer { order: 1; }
.od-rows-title { order: 2; }
.od-row { order: 3; }
.od-summary { order: 4; }
.od-note { order: 5; }
.od-history { order: 6; }

.od-title { display: flex; align-items: center; gap: 6px; }
.od-title h1 { flex-grow: 1; margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.od-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.od-date { font-size: 12px; color: var(--fg-3); }

.od-h2 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.od-card { display: flex; flex-direction: column; gap: var(--space-2); padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.od-history { gap: 10px; }
.od-card__head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.od-profile { display: inline-flex; align-items: center; min-height: 44px; font-size: 12.5px; font-weight: 700; color: var(--brand-fg); text-decoration: none; }

.od-row { display: flex; flex-direction: column; gap: var(--space-2); }
.od-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); }
.od-actions__wide { grid-column: 1 / -1; }

.od-menu { display: flex; flex-direction: column; gap: var(--space-1); }
.od-menu :deep(.bx-btn) { justify-content: flex-start; }
.od-menu__group { display: flex; flex-direction: column; gap: var(--space-1); padding-block-start: var(--space-2); border-top: 1px solid var(--line); }
.od-menu__h { margin: 0; font-size: 13px; line-height: 20px; font-weight: 800; color: var(--fg-2); }
.od-note { display: flex; flex-direction: column; gap: 6px; padding: 14px; background: var(--warn-soft); border-radius: 18px; }
.od-note__title { display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 800; }
.od-note p { margin: 0; font-size: 13px; line-height: 22px; color: var(--fg-2); }
.od-note__hint { font-size: 11.5px; color: var(--fg-2); }

@media (min-width: 1200px) {
  .od-back { display: inline-flex; align-items: center; gap: var(--space-1); align-self: flex-start; font-size: 13px; font-weight: 700; color: var(--fg-2); text-decoration: none; }
  .od-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
  .od-title { gap: 10px; flex-wrap: wrap; }
  .od-title h1 { flex-grow: 0; font-size: 24px; line-height: 36px; }
  .od-date { font-size: 12.5px; }
  .od-tools { display: flex; gap: var(--space-2); }

  .od-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: var(--space-4); align-items: start; }
  .od-col { display: flex; flex-direction: column; gap: var(--space-3); }
  .od-customer, .od-rows-title, .od-row, .od-summary, .od-note, .od-history { order: 0; }

  .od-h2 { font-size: 16px; line-height: 26px; }
  .od-card { gap: 10px; padding: var(--space-4); border-radius: 20px; }
  .od-profile { min-height: 0; }
  .od-row--current { padding-bottom: var(--space-1); }
  .od-actions { display: flex; flex-wrap: wrap; }
  .od-note { gap: var(--space-2); padding: var(--space-4); border-radius: 20px; }
}
</style>
