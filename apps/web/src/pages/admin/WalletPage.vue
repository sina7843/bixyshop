<script setup lang="ts">
// s5-admin-wallet: wallets and transactions (stage5/WalletMobile.dc.html, stage5/WalletDesktop.dc.html).
import { computed, reactive, ref, watchEffect } from 'vue'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { BottomSheet, Button, ConfirmDialog, FilterBar, IconButton, Pagination, SegmentedControl, StatCard, StatusChip, Tabs, TextField } from '@/ds'
import { useScreen } from '@/fixtures'
import { toLatinDigits } from '@bixyshop/shared'
import { formatToman } from '@/lib/format'
import { isDesktop } from '@/lib/viewport'
import { notConnected, toast } from '@/lib/toast'
import { errorMessage } from '@/lib/api'
import { adminRefunds, adminWalletTx, faWhen, refundDecide, refundReasonFa, toman } from '@/lib/orders'
import { faDigits } from '@/lib/format'

type Fixture = typeof import('@/fixtures/screens/s5-admin-wallet').default
type Pending = Fixture['pending'][number] & { id?: string; mine?: boolean }
const KIND_TONE: Record<string, string> = { refund: 'info', adjust: 'warn', topup: 'ok', payment: 'neutral' }

// BIXY-05 loader (finance): refunds waiting for a second person, and the wallet ledger. Manual adjustment (D8) and
// top-ups are not built; their form stays and answers «not connected».
async function load(): Promise<Fixture> {
  const [{ refunds }, { transactions }] = [await adminRefunds('requested'), await adminWalletTx()]
  const pending = refunds.map((r) => ({
    id: r.id,
    mine: r.mine,
    title: r.lineNo ? `سفارش ${r.number}، ردیف ${faDigits(r.lineNo)} (${r.label})` : `سفارش ${r.number}، پرداخت دیرهنگام یا تکراری`,
    order: String(r.number),
    meta: `${refundReasonFa(r.reason)}، ${faWhen(r.createdAt)}${r.mine ? '، درخواست شما (تأیید با همکار دیگر)' : ''}`,
    amount: toman(r.amountIrr),
  }))
  const total = (n: number) => `${formatToman(n)}`
  return {
    mobile: { stats: [{ icon: 'alert', tone: 'warn', label: 'برگشت وجه منتظر', value: faDigits(pending.length), hint: '' }] },
    desktop: { stats: [{ icon: 'alert', tone: 'warn', label: 'برگشت وجه منتظر تأیید', value: faDigits(pending.length), hint: '' }] },
    kinds: [{ label: 'همه' }, { label: 'شارژ کیف پول' }, { label: 'پرداخت سفارش' }, { label: 'برگشت وجه' }, { label: 'اصلاح کیف پول' }],
    pending,
    tx: transactions.map((t) => {
      const a = toman(t.amountIrr)
      return { ref: t.id.slice(0, 8).toUpperCase(), date: faWhen(t.createdAt), phone: t.phone ?? '', note: refundReasonFa(t.reason ?? ''), kind: t.kindFa, tone: KIND_TONE[t.kind] ?? 'neutral', amount: (a < 0 ? '−' : '+') + total(Math.abs(a)), credit: a >= 0, by: 'سیستم', status: t.status }
    }),
    pages: 1,
    adjust: { kinds: [{ value: 'add', label: 'افزایش' }, { value: 'sub', label: 'کاهش' }], kind: 'add', phone: '', customer: '', balance: 0, amount: '', reasonPlaceholder: 'اصلاح دستی هنوز فعال نیست' },
  } as unknown as Fixture
}
import { canCustomer } from '@/lib/session'
import { useRoute } from 'vue-router'

const { data: fx, state: screen, retry } = useScreen<Fixture>('s5-admin-wallet', { load })
const stats = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile).stats : []))

// API: GET /admin/wallet/transactions?kind=&q=&page= will do this on the server; until then tab and search narrow the loaded rows.
const kind = ref(0)
const query = ref('')
const clearFilters = () => ((kind.value = 0), (query.value = ''))
// D29: transaction status chip (text + icon, never colour only).
const txStatus = { done: ['ok', 'انجام‌شده'], failed: ['err', 'ناموفق'], unknown: ['warn', 'نامشخص'] } as const
const page = ref(1)
const rows = computed(() => {
  if (!fx.value) return []
  const k = kind.value ? fx.value.kinds[kind.value].label : null
  const q = query.value.trim()
  return fx.value.tx.filter((t) => (!k || t.kind === k) && (!q || [t.ref, t.phone, t.note].some((v) => v.includes(q))))
})

// DS-12: approve and reject run only after the confirm dialog (reject needs a reason).
// API: POST /admin/wallet/refunds/:id/approve | /reject { reason }
const decide = ref<{ kind: 'approve' | 'reject'; item: Pending } | null>(null)
async function confirmDecision(reason?: string) {
  const d = decide.value
  decide.value = null
  if (!d) return
  if (!d.item.id) return notConnected(d.kind === 'approve' ? 'WalletPage:approveRefund' : 'WalletPage:rejectRefund')
  try {
    // The server refuses the requester (separation of duties) and a second decision.
    await refundDecide(d.item.id, d.kind, reason)
    toast(d.kind === 'approve' ? 'برگشت وجه تأیید شد و به کیف پول مشتری رفت' : 'درخواست برگشت وجه رد شد')
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  }
}

// D8: manual increase/decrease stays, only for «مالی» (same check as C14), with a required reason and a confirm step.
const canWallet = computed(() => canCustomer('wallet'))
// /admin/wallet?adjust=<phone> (from the customers page) opens the form for that customer.
const adjustPhone = useRoute().query.adjust
const sheet = ref(typeof adjustPhone === 'string')
const form = reactive({ phone: typeof adjustPhone === 'string' ? adjustPhone : undefined, kind: undefined as string | undefined, amount: undefined as string | undefined, reason: '' })
watchEffect(() => {
  if (!fx.value) return
  form.phone ??= fx.value.adjust.phone
  form.kind ??= fx.value.adjust.kind
  form.amount ??= fx.value.adjust.amount
})
const reasonError = ref('')
const amountError = ref('')
const saving = ref(false)
// The typed amount as a whole number string (Persian digits and «٬»/«,» separators allowed), else null.
const adjustAmount = computed(() => {
  const t = toLatinDigits(form.amount ?? '').replace(/[٬,\s]/g, '')
  return /^\d+$/.test(t) && !/^0+$/.test(t) ? t : null
})
const adjustConfirm = ref(false)
function submitAdjust() {
  reasonError.value = form.reason.trim() ? '' : 'دلیل را بنویسید.'
  amountError.value = !adjustAmount.value
    ? 'مبلغ را درست وارد کنید.'
    : form.kind === 'sub' && fx.value && BigInt(adjustAmount.value) > BigInt(fx.value.adjust.balance)
      ? 'موجودی کیف پول کمتر از این مبلغ است.'
      : ''
  if (reasonError.value || amountError.value) return
  adjustConfirm.value = true // DS-12 / D8: confirm first
}
function confirmAdjust() {
  adjustConfirm.value = false
  // API: POST /admin/wallet/adjustments { phone, kind, amount, reason }
  notConnected('WalletPage:submitAdjust')
}
// Desktop: a card beside the table. Mobile: a bottom sheet opened by the edit button.
const adjustWrap = computed(() =>
  isDesktop.value
    ? { is: 'section', class: 'wal-card wal-adjust' }
    : { is: BottomSheet, title: 'اصلاح دستی کیف پول', open: sheet.value, 'onUpdate:open': (v: boolean) => (sheet.value = v) },
)
</script>

<template>
  <main v-if="fx" class="adm-page wal">
    <div class="wal-head">
      <div class="wal-head__text">
        <h1>کیف پول و تراکنش‌ها</h1>
        <p v-if="isDesktop" class="wal-head__lead">همه حرکت‌های کیف پول مشتریان. هر اصلاح دستی با دلیل و نام ثبت‌کننده می‌ماند. ارقام نمونه‌اند.</p>
      </div>
      <IconButton v-if="!isDesktop && canWallet" icon="edit" label="اصلاح دستی کیف پول" @click="sheet = true" />
    </div>

    <div class="wal-stats">
      <StatCard v-for="s in stats" :key="s.label" :icon="s.icon" :tone="s.tone" :label="s.label" :value="s.value" :hint="s.hint || undefined" />
    </div>

    <section v-if="fx.pending.length" class="wal-pending" aria-labelledby="wal-pending-t">
      <h2 id="wal-pending-t" class="wal-pending__title">برگشت وجه منتظر تأیید</h2>
      <div v-for="p in fx.pending" :key="p.title" class="wal-pend">
        <span class="wal-pend__text">
          <b class="wal-pend__title">{{ p.title }}</b>
          <small class="wal-pend__meta">{{ p.meta }}</small>
        </span>
        <b class="wal-pend__amount">{{ formatToman(p.amount) }} <span class="wal-pend__unit">تومان</span></b>
        <div class="wal-pend__actions">
          <Button variant="secondary" :size="isDesktop ? 'sm' : 'md'" icon="check" @click="decide = { kind: 'approve', item: p }">تأیید برگشت وجه</Button>
          <Button variant="ghost" :size="isDesktop ? 'sm' : 'md'" @click="decide = { kind: 'reject', item: p }">رد</Button>
        </div>
      </div>
    </section>

    <div class="wal-cols">
      <section class="wal-tx" aria-label="تراکنش‌ها">
        <div class="wal-tx__bar">
          <Tabs v-model:active="kind" :items="[...fx.kinds]" />
          <!-- API: GET /admin/wallet/transactions/export -->
          <Button @click="notConnected('WalletPage:خروجی فایل')" v-if="isDesktop" variant="ghost" size="sm" icon="file">خروجی فایل</Button>
        </div>
        <template v-if="isDesktop">
          <FilterBar v-model:query="query" search="موبایل، شماره پیگیری یا سفارش" />
          <div class="wal-scroll" tabindex="0" role="region" aria-label="جدول تراکنش‌ها، با اسکرول افقی">
            <table class="wal-table">
              <thead>
                <tr>
                  <th>تراکنش</th>
                  <th>مشتری</th>
                  <th>نوع</th>
                  <th class="wal-table__amount">مبلغ (تومان)</th>
                  <th>وضعیت</th>
                  <th>ثبت‌کننده</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in rows" :key="t.ref">
                  <td><bdi class="bx-id wal-table__ref">{{ t.ref }}</bdi><div class="wal-table__sub">{{ t.date }}</div></td>
                  <td><bdi class="bx-id">{{ t.phone }}</bdi><div class="wal-table__sub">{{ t.note }}</div></td>
                  <td><StatusChip :tone="t.tone" size="sm">{{ t.kind }}</StatusChip></td>
                  <td dir="ltr" :class="['wal-table__amount', { 'is-credit': t.credit }]">{{ t.amount }}</td>
                  <td><StatusChip :tone="txStatus[t.status][0]" size="sm">{{ txStatus[t.status][1] }}</StatusChip></td>
                  <td class="wal-table__by">{{ t.by }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <NoResults v-if="!rows.length" @clear="clearFilters" />
          <div class="wal-pager"><Pagination v-model:page="page" :pages="fx.pages" /></div>
        </template>
        <div v-else class="wal-list">
          <div v-for="t in rows" :key="t.ref" class="wal-row">
            <span class="wal-row__text">
              <span class="wal-row__top"><StatusChip :tone="t.tone" size="sm">{{ t.kind }}</StatusChip><bdi class="bx-id wal-row__phone">{{ t.phone }}</bdi></span>
              <small class="wal-row__meta">{{ t.note }}، {{ t.date }}، {{ t.by }}</small>
            </span>
            <b dir="ltr" :class="['wal-row__amount', { 'is-credit': t.credit }]">{{ t.amount }}</b>
          </div>
          <NoResults v-if="!rows.length" @clear="clearFilters" />
        </div>
      </section>

      <component :is="adjustWrap.is" v-if="canWallet" v-bind="adjustWrap">
        <h2 v-if="isDesktop" class="wal-card__title">اصلاح دستی کیف پول</h2>
        <form class="wal-form" novalidate @submit.prevent="submitAdjust">
          <!-- API: GET /admin/customers?phone= fills the customer line under the field. -->
          <TextField v-model:value="form.phone" label="موبایل مشتری" dir="ltr" :success="fx.adjust.customer" />
          <SegmentedControl v-model:value="form.kind" label="نوع" :options="[...fx.adjust.kinds]" />
          <TextField v-model:value="form.amount" label="مبلغ" suffix="تومان" :error="amountError" />
          <TextField v-model:value="form.reason" label="دلیل" :placeholder="fx.adjust.reasonPlaceholder" required multiline :rows="3" :error="reasonError" help="مشتری فقط «اصلاح کیف پول» و مبلغ را می‌بیند؛ دلیل داخلی می‌ماند." />
          <Button variant="primary" block icon="check" :loading="saving" @click="submitAdjust">ثبت اصلاح</Button>
        </form>
      </component>
    </div>
    <ConfirmDialog v-if="decide?.kind === 'approve'" title="تأیید برگشت وجه؟" confirm-label="تأیید" @cancel="decide = null" @confirm="confirmDecision">
      {{ formatToman(decide.item.amount) }} تومان برای سفارش <bdi class="bx-id">{{ decide.item.order }}</bdi> برگشت داده می‌شود.
    </ConfirmDialog>
    <ConfirmDialog v-else-if="decide" title="رد برگشت وجه؟" confirm-label="رد درخواست" require-reason @cancel="decide = null" @confirm="confirmDecision">
      علت رد را بنویسید.
    </ConfirmDialog>
    <ConfirmDialog v-if="adjustConfirm" title="اصلاح کیف پول؟" confirm-label="ثبت اصلاح" @cancel="adjustConfirm = false" @confirm="confirmAdjust">
      {{ formatToman(adjustAmount) }} تومان {{ form.kind === 'sub' ? 'از' : 'به' }} کیف پول <bdi class="bx-id">{{ form.phone }}</bdi> {{ form.kind === 'sub' ? 'کم' : 'اضافه' }} می‌شود. علت و نام شما در تاریخچه ثبت می‌شود.
    </ConfirmDialog>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
/* The design root sets font-family: var(--font-sans), so page text (not DS components) uses Ravi digits. */
.wal { font-family: var(--font-sans); }
.wal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.wal-head__text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
h1 { font-size: 20px; line-height: 32px; font-weight: 900; }
.wal-head__lead { font-size: 13px; line-height: 22px; color: var(--fg-2); }

.wal-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }

.wal-pending { display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--warn-soft); border-radius: 18px; }
.wal-pending__title { font-size: 14px; font-weight: 800; }
.wal-pend { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 8px; padding: 10px 12px; background: var(--surface); border-radius: 14px; }
.wal-pend__text { display: contents; }
.wal-pend__title { font-size: 13px; font-weight: 800; }
.wal-pend__meta { grid-row: 2; grid-column: 1 / -1; font-size: 11.5px; color: var(--fg-3); }
.wal-pend__amount { font-size: 13px; font-weight: 900; white-space: nowrap; }
.wal-pend__unit { display: none; font-size: 11px; font-weight: 500; color: var(--fg-3); }
.wal-pend__actions { grid-column: 1 / -1; display: grid; grid-template-columns: 2fr 1fr; gap: 8px; }

.wal-cols, .wal-tx { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.wal-list { display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; }
.wal-row { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--line); }
.wal-row__text { display: flex; flex-direction: column; gap: 2px; flex-grow: 1; min-width: 0; }
.wal-row__top { display: flex; align-items: center; gap: 6px; }
.wal-row__phone { font-size: 12px; color: var(--fg-3); }
.wal-row__meta { font-size: 11.5px; color: var(--fg-3); }
.wal-row__amount { font-size: 13.5px; font-weight: 800; color: var(--fg); white-space: nowrap; }
.is-credit { color: var(--ok); }

.wal-form { display: flex; flex-direction: column; gap: 12px; }

@media (min-width: 1200px) {
  h1 { font-size: 24px; line-height: 36px; }
  .wal-stats { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .wal-pending { padding: 14px 16px; border-radius: 20px; }
  .wal-pend { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
  .wal-pend__text { display: flex; flex-direction: column; flex-grow: 1; min-width: 200px; }
  .wal-pend__title { font-size: 13.5px; }
  .wal-pend__amount { font-size: 14px; }
  .wal-pend__unit { display: inline; }
  .wal-pend__actions { display: contents; }

  .wal-cols { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(280px, 1fr); gap: 16px; align-items: start; }
  .wal-tx, .wal-card { display: flex; flex-direction: column; padding: 16px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; }
  .wal-tx { gap: 10px; }
  .wal-card { gap: 12px; }
  .wal-card__title { font-size: 16px; line-height: 26px; font-weight: 800; }
  .wal-tx__bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .wal-scroll { overflow-x: auto; }
  .wal-table { width: 100%; min-width: 680px; border-collapse: separate; border-spacing: 0; font-size: 13px; line-height: 20px; }
  .wal-table th { text-align: start; padding: 8px 12px; background: var(--surface-2); color: var(--fg-2); font-size: 12px; font-weight: 800; }
  .wal-table th:first-child { border-radius: 0 10px 10px 0; }
  .wal-table th:last-child { border-radius: 10px 0 0 10px; }
  .wal-table td { padding: 10px 12px; border-bottom: 1px solid var(--line); }
  /* Visual left in both: the RTL header ends there, the LTR amount starts there. */
  .wal-table th.wal-table__amount { text-align: end; }
  .wal-table td.wal-table__amount { text-align: start; }
  .wal-table td.wal-table__amount { font-weight: 800; color: var(--fg); }
  .wal-table td.wal-table__amount.is-credit { color: var(--ok); }
  .wal-table__ref { font-weight: 800; }
  .wal-table__sub { font-size: 11.5px; color: var(--fg-3); }
  .wal-table__by { color: var(--fg-2); }
  .wal-pager { display: flex; justify-content: center; }
}
</style>
