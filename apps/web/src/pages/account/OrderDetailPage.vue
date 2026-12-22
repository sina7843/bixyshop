<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { Breadcrumb, Button, DeliveryRow, KeyValueList, Notice, PaymentChip, ProgressSteps } from '@/ds'
import { useScreen } from '@/fixtures'
import { errorMessage } from '@/lib/api'
import { formatToman, faDigits } from '@/lib/format'
import { accountOf, faWhen, lineChip, lineUpdated, orderGet, paymentChip, paymentStart, revealCode, toman, ORDER_STATUS_FA, type OrderDto } from '@/lib/orders'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { copied, toast } from '@/lib/toast'

type Fixture = typeof import('@/fixtures/screens/s3-order-detail').default
type Screen = Omit<Fixture, 'loginRow'> & { loginRow?: Fixture['rows'][number]; live?: OrderDto }

const route = useRoute()
const router = useRouter()

// BIXY-05 loader: the buyer's order (receipt, rows, payments, timeline). The design link uses the order number.
async function load(): Promise<Screen> {
  const { order: o } = await orderGet(String(route.params.orderId ?? ''))
  const delivered = o.lines.filter((l) => l.status === 'delivered').length
  const paid = o.payments.find((p) => p.status === 'paid')
  return {
    user: 'حساب من',
    cartCount: 0,
    orderNo: `#${o.number}`,
    payment: paymentChip(o.status, o.payments),
    meta: `${faWhen(o.createdAt)}، ${faDigits(o.lines.length)} ردیف، ${faDigits(delivered)} ردیف واریز شد`,
    rows: o.lines.map((l) => ({ index: l.lineNo, of: o.lines.length, pkg: l.label, game: l.gameName, account: accountOf(l), payment: paymentChip(o.status, o.payments), fulfillment: lineChip(l.status), updated: lineUpdated(l) })),
    pay: { total: toman(o.totalIrr), fromWallet: toman(paid?.walletIrr), fromGateway: toman(paid?.amountIrr), coupon: '', gatewayRef: paid?.refId ?? '' },
    live: o,
  } as unknown as Screen
}
const { data: fx, state: screen, retry } = useScreen<Screen>('s3-order-detail', { load })
const live = computed(() => fx.value?.live ?? null)

useShell(() => ({ nav: null, tab: 3, footer: 'none', cartCount: fx.value?.cartCount ?? null, user: fx.value?.user ?? null }))

const crumbs = computed(() => [
  { label: 'حساب من', to: { name: 'account-orders' } },
  { label: 'سفارش‌ها', to: { name: 'account-orders' } },
  fx.value?.orderNo ?? '',
])

const tomanText = (n: number) => `${formatToman(n)} تومان`

const pay = computed(() => {
  const p = fx.value?.pay
  if (!p) return []
  if (live.value)
    return [
      { label: 'مبلغ کل', value: tomanText(p.total) },
      ...(p.fromWallet ? [{ label: 'از کیف پول', value: tomanText(p.fromWallet) }] : []),
      ...(p.fromWallet && p.fromGateway ? [{ label: 'از درگاه', value: tomanText(p.fromGateway) }] : []),
      { label: 'وضعیت', value: ORDER_STATUS_FA[live.value.status] },
      ...(p.gatewayRef ? [{ label: 'کد پیگیری درگاه', value: p.gatewayRef, ltr: true, copy: true }] : []),
    ]
  return [
    { label: 'مبلغ کل', value: tomanText(p.total) },
    { label: 'از کیف پول', value: tomanText(p.fromWallet) },
    { label: 'از درگاه', value: tomanText(p.fromGateway) },
    { label: 'کد تخفیف', value: p.coupon, ltr: true },
    { label: 'کد پیگیری درگاه', value: p.gatewayRef, ltr: true, copy: true },
  ]
})

// V-04: `?state=login` adds a login-delivery row (staging review state); the server sends «رمز» masked.
type Row = NonNullable<typeof fx.value>['rows'][number]
const rows = computed<Row[]>(() => (!fx.value ? [] : route.query.state === 'login' && fx.value.loginRow ? [...fx.value.rows, fx.value.loginRow] : fx.value.rows))

// Customers cannot edit or cancel a placed order: the only action is a support request, which carries the order (C2).
const support = computed(() => ({ name: 'account-support-new', query: { order: String(route.params.orderId ?? '') } }))

// DESIGN REVIEW NEEDED (BIXY-05): one-time code disclosure, payment of an unpaid order and the timeline have no board.
const codes = reactive<Record<number, string[]>>({})
const busy = ref('')
const lineOf = (index: number) => live.value?.lines.find((l) => l.lineNo === index)
async function showCode(index: number) {
  if (!live.value) return
  busy.value = `code-${index}`
  try {
    codes[index] = (await revealCode(live.value.id, index)).codes
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    busy.value = ''
  }
}
const payable = computed(() => live.value?.status === 'PAYMENT_PENDING' || live.value?.status === 'PAYMENT_FAILED')
const held = computed(() => live.value?.status === 'KYC_REQUIRED' || live.value?.status === 'REVIEW_REQUIRED')
async function payNow() {
  busy.value = 'pay'
  try {
    await router.push((await paymentStart(live.value!.id)).redirectUrl)
  } catch (e) {
    toast(errorMessage(e), 'err')
    await retry()
  } finally {
    busy.value = ''
  }
}
const timeline = computed(() => (live.value?.events ?? []).map((e, i, all) => ({ title: e.titleFa, note: faWhen(e.at), state: (i === all.length - 1 ? 'current' : 'done') as 'current' | 'done' })))
</script>

<template>
  <main v-if="fx" class="od">
    <Breadcrumb :items="crumbs" />
    <div class="od__head">
      <div class="od__title">
        <h1>سفارش <bdi class="bx-id">{{ fx.orderNo }}</bdi></h1>
        <p v-if="isDesktop" class="od__meta">{{ fx.meta }}</p>
      </div>
      <PaymentChip :status="fx.payment" />
      <p v-if="!isDesktop" class="od__meta">{{ fx.meta }}</p>
    </div>

    <div class="od__cols">
      <section class="od__rows">
        <h2>ردیف‌ها</h2>
        <template v-for="r in rows" :key="r.index">
          <DeliveryRow v-bind="r" />
          <div v-if="lineOf(r.index)?.fulfillmentType === 'code' && lineOf(r.index)?.status === 'delivered'" class="od__code">
            <template v-if="codes[r.index]">
              <bdi v-for="c in codes[r.index]" :key="c" class="bx-id od__code-value">{{ c }}</bdi>
              <span class="od__code-note">این کد فقط همین یک بار نمایش داده می‌شود؛ آن را جای امنی نگه دارید.</span>
            </template>
            <Button v-else-if="lineOf(r.index)?.codeAvailable" variant="secondary" size="sm" icon="eye" :loading="busy === `code-${r.index}`" @click="showCode(r.index)">نمایش کد ردیف {{ faDigits(r.index) }}</Button>
            <span v-else class="od__code-note">کد این ردیف {{ faWhen(lineOf(r.index)?.codeShownAt) }} نمایش داده شد.</span>
          </div>
        </template>
        <Notice v-if="held" tone="warn" title="در انتظار احراز">پیش از پرداخت، احراز هویت این خرید لازم است.</Notice>
        <Button v-if="held && live" variant="primary" size="lg" :block="!isDesktop" icon="shield" :to="`/checkout/verify?quote=${live.quoteId}&order=${live.id}`">ادامه احراز</Button>
        <Button v-if="payable" variant="primary" size="lg" :block="!isDesktop" icon="lock" :loading="busy === 'pay'" @click="payNow">پرداخت سفارش</Button>
        <section v-if="timeline.length" class="od__card">
          <h2>روند سفارش</h2>
          <ProgressSteps :steps="timeline" />
        </section>
      </section>

      <aside class="od__side">
        <section class="od__card">
          <h2>پرداخت</h2>
          <KeyValueList @copy="copied" :items="pay" />
        </section>
        <section v-if="isDesktop" class="od__card od__card--help">
          <h2>اصلاح یا لغو</h2>
          <p class="od__card-text">سفارش ثبت‌شده را خودتان ویرایش یا لغو نمی‌کنید. برای اصلاح آی‌دی یا لغو یک ردیف، از پشتیبانی درخواست بدهید.</p>
          <Button variant="secondary" block icon="chat" :to="support">درخواست از پشتیبانی</Button>
        </section>
        <template v-else>
          <Notice tone="info" title="اصلاح یا لغو">سفارش ثبت‌شده را خودتان ویرایش یا لغو نمی‌کنید. برای اصلاح آی‌دی یا لغو یک ردیف، از پشتیبانی درخواست بدهید.</Notice>
          <Button variant="secondary" size="lg" block icon="chat" :to="support">درخواست از پشتیبانی برای این سفارش</Button>
        </template>
      </aside>
    </div>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.od {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: var(--space-4) var(--space-4) var(--space-8);
}
.od__code {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 4px;
}
.od__code-value {
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.04em;
}
.od__code-note {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.od__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
h1 {
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.od__meta {
  flex-basis: 100%;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.od__cols,
.od__side {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.od__rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.od__rows h2 {
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.od__card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.od__card h2 {
  font-size: 16px;
  line-height: 26px;
  font-weight: 800;
}
.od__card-text {
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}

@media (min-width: 1200px) {
  .od {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: var(--space-8) var(--space-8) 64px;
    gap: 24px;
  }
  .od__head {
    gap: 16px;
  }
  .od__title {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  h1 {
    font-size: 28px;
    line-height: 42px;
  }
  .od__meta {
    font-size: 14px;
    line-height: 24px;
  }
  .od__cols {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 24px;
    align-items: flex-start;
  }
  .od__rows {
    flex: 999 1 560px;
    gap: 12px;
  }
  .od__side {
    flex: 1 1 340px;
    min-width: 0;
    gap: 16px;
  }
  .od__card {
    padding: 20px;
  }
  .od__card--help {
    gap: 12px;
  }
}
</style>
