<script setup lang="ts">
// P05 payment result: success / failed / pending / unknown / canceled, picked by ?status= (default success).
// D25 / F-UI-10: «در انتظار تأیید» (pending: the bank answered, confirmation is on its way) is not «نامشخص» (unknown:
// no answer yet); both re-check by themselves.
// F-UI-09: /account/wallet/result?status=success|failed|pending|unknown is the wallet top-up result on the same template.
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { Button, DeliveryRow, ResultState, Spinner } from '@/ds'
import type { DeliveryAccountItem, DeliveryFulfillmentStatus, DeliveryPaymentStatus } from '@/ds/DeliveryRow.vue'
import type { KeyValueItem } from '@/ds/KeyValueList.vue'
import type { TabBarItem } from '@/ds/TabBar.vue'
import { useScreenData } from '@/fixtures'
import { asset } from '@/lib/assets'
import { formatToman } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

type Status = 'success' | 'failed' | 'pending' | 'unknown' | 'canceled'

interface Board {
  description: string
  /** `amount` = toman, formatted here; otherwise `value` as is. */
  details: (KeyValueItem & { amount?: number })[]
  note?: string
}
interface ResultData {
  status: Status
  image: string
  title: string
  orderId?: string
  cartCount?: number
  user?: string
  tab: number
  tabs?: TabBarItem[]
  autoCheck?: string
  mobile: Board
  desktop: Board
  rows?: { index: number; of: number; pkg: string; game: string; account: DeliveryAccountItem[]; payment: DeliveryPaymentStatus; fulfillment: DeliveryFulfillmentStatus; updated: string }[]
}

const route = useRoute()
const wallet = computed(() => route.path.startsWith('/account/wallet/'))
const statuses = computed<Status[]>(() => (wallet.value ? ['success', 'failed', 'pending', 'unknown'] : ['success', 'failed', 'pending', 'unknown', 'canceled']))
const status = computed<Status>(() => statuses.value.find((s) => s === route.query.status) ?? 'success')

// ST-02: the static copy of each status, so the page renders without fixtures (as in production). Order number,
// amounts and row count come with the payment API (BIXY-05); only the boards' samples (?fixture=design) have them.
const plain = (description: string, note?: string): Board => ({ description, details: [], note })
const both = (b: Board) => ({ mobile: b, desktop: b })
const staticResult: Record<Status, ResultData> = {
  success: {
    status: 'success', image: 'States/payment-success.png', title: 'پرداخت تأیید شد', tab: 3,
    ...both(plain('سفارش شما ثبت شد و ردیف‌های آن در صف انجام است. وضعیت هر ردیف را جدا در «سفارش‌ها» می‌بینید.', '«پرداخت تأیید شده» یعنی مبلغ دریافت شد. انجام هر بسته در بازی جدا اطلاع داده می‌شود.')),
  },
  failed: {
    status: 'failed', image: 'States/payment-failed.png', title: 'پرداخت انجام نشد', tab: 2,
    ...both(plain('سفارشی ثبت نشد و سبد شما دست‌نخورده است. سهم کیف پول کم نشد. اگر مبلغی از حساب بانکی شما کم شده، بانک آن را برمی‌گرداند (مدت دقیق: منتظر تأیید فنی).')),
  },
  pending: {
    status: 'pending', image: 'States/payment-pending.png', title: 'پرداخت در انتظار تأیید', tab: 3,
    ...both(plain('تأیید بانک معمولاً چند دقیقه طول می‌کشد. این صفحه خودش به‌روز می‌شود.')),
  },
  unknown: {
    status: 'unknown', image: 'States/payment-pending.png', title: 'در انتظار پاسخ درگاه', tab: 3,
    ...both(plain('پاسخ بانک هنوز نرسیده است. تا روشن شدن نتیجه دوباره پرداخت نکنید. این صفحه خودش به‌روز می‌شود و نتیجه را پیامک هم می‌کنیم.')),
  },
  canceled: {
    status: 'canceled', image: 'States/payment-failed.png', title: 'پرداخت لغو شد', tab: 2,
    mobile: plain('پرداخت را در درگاه لغو کردید. سفارشی ثبت نشد، مبلغی کم نشد و سبد شما دست‌نخورده است.'),
    desktop: plain('پرداخت را در درگاه لغو کردید. سفارشی ثبت نشد، مبلغی کم نشد و سبد شما دست‌نخورده است.', 'پیش از پرداخت دوباره، قیمت‌ها و احراز لازم دوباره بررسی می‌شوند.'),
  },
}
// Copy parallel to the payment results; the amount and the reference come with the top-up API (BIXY-05).
const walletResult: Record<Exclude<Status, 'canceled'>, ResultData> = {
  success: {
    status: 'success', image: 'States/payment-success.png', title: 'کیف پول شارژ شد', tab: 4,
    ...both(plain('مبلغ به موجودی کیف پول شما اضافه شد و در خرید بعدی قابل استفاده است.')),
  },
  failed: {
    status: 'failed', image: 'States/payment-failed.png', title: 'شارژ انجام نشد', tab: 4,
    ...both(plain('موجودی کیف پول تغییری نکرد. اگر مبلغی از حساب بانکی شما کم شده، بانک آن را برمی‌گرداند (مدت دقیق: منتظر تأیید فنی).')),
  },
  pending: {
    status: 'pending', image: 'States/payment-pending.png', title: 'شارژ در انتظار تأیید', tab: 4,
    ...both(plain('تأیید بانک معمولاً چند دقیقه طول می‌کشد. این صفحه خودش به‌روز می‌شود.')),
  },
  unknown: {
    status: 'unknown', image: 'States/payment-pending.png', title: 'نتیجه شارژ هنوز مشخص نیست', tab: 4,
    ...both(plain('پاسخ بانک هنوز نرسیده است. تا روشن شدن نتیجه دوباره شارژ نکنید. این صفحه خودش به‌روز می‌شود و نتیجه را پیامک هم می‌کنیم.')),
  },
}
const walletSample = useScreenData<{ details: Board['details'] }>('s4-wallet-result')
const sample = useScreenData<ResultData>(() => `s3-payment-result-${status.value}`)
const fx = computed<ResultData>(() => {
  if (!wallet.value) return sample.value ?? staticResult[status.value]
  const base = walletResult[status.value as Exclude<Status, 'canceled'>]
  if (!walletSample.value) return base
  const b = { ...base.mobile, details: walletSample.value.details }
  return { ...base, mobile: b, desktop: b, autoCheck: status.value === 'pending' || status.value === 'unknown' ? 'بررسی خودکار هر ۱۵ ثانیه (نمونه)' : undefined }
})
const board = computed(() => (isDesktop.value ? fx.value.desktop : fx.value.mobile))
const details = computed<KeyValueItem[]>(() =>
  board.value.details.map(({ amount, ...d }) => (amount == null ? d : { ...d, value: `${formatToman(amount)} تومان` })),
)

useShell(() => ({
  tab: fx.value.tab,
  tabs: fx.value.tabs ?? null,
  cartCount: fx.value.cartCount ?? null,
  user: fx.value.user ?? null,
}))

const busy = ref(false)
function retryPayment() {
  // API: POST /checkout/pay (re-checks prices and required verification, then redirects to the gateway)
  notConnected('PaymentResultPage:retryPayment')
}
function recheck() {
  // API: GET /payments/:id/status (same call the automatic check repeats)
  notConnected('PaymentResultPage:recheck')
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: F-UI-10 (status=pending), F-UI-09 (wallet top-up results) -->
  <main class="result">
    <h1 class="bx-sr">{{ wallet ? 'نتیجه شارژ کیف پول' : 'نتیجه پرداخت' }}</h1>
    <section class="result__card">
      <ResultState :status="fx.status" :image="asset(fx.image)" :title="fx.title" :description="board.description" :details="details" />
      <div v-if="fx.autoCheck" class="result__auto">
        <Spinner :size="16" />
        <span>{{ fx.autoCheck }}</span>
      </div>
      <div class="result__actions">
        <template v-if="wallet">
          <Button v-if="fx.status === 'pending' || fx.status === 'unknown'" variant="secondary" size="lg" :block="!isDesktop" icon="refresh" :loading="busy" @click="recheck">بررسی دوباره</Button>
          <Button :variant="fx.status === 'pending' || fx.status === 'unknown' ? 'ghost' : 'primary'" size="lg" :block="!isDesktop" icon="wallet" to="/account/wallet">بازگشت به کیف پول</Button>
        </template>
        <template v-else-if="fx.status === 'success'">
          <Button variant="primary" size="lg" :block="!isDesktop" icon-end="arrow-left" :to="fx.orderId ? `/account/orders/${fx.orderId}` : '/account/orders'">پیگیری سفارش</Button>
          <Button variant="ghost" :size="isDesktop ? 'lg' : 'md'" :block="!isDesktop" to="/">بازگشت به خانه</Button>
        </template>
        <template v-else-if="fx.status === 'unknown' || fx.status === 'pending'">
          <Button variant="secondary" size="lg" :block="!isDesktop" icon="refresh" :loading="busy" @click="recheck">بررسی دوباره</Button>
          <Button variant="ghost" :size="isDesktop ? 'lg' : 'md'" :block="!isDesktop" icon="chat" to="/account/support">تماس با پشتیبانی</Button>
        </template>
        <template v-else>
          <Button variant="primary" size="lg" :block="!isDesktop" icon="refresh" :loading="busy" @click="retryPayment">
            {{ fx.status === 'failed' ? 'تلاش دوباره برای پرداخت' : 'پرداخت دوباره' }}
          </Button>
          <Button variant="ghost" :size="isDesktop ? 'lg' : 'md'" :block="!isDesktop" icon="chevron-right" to="/cart">بازگشت به سبد</Button>
        </template>
      </div>
    </section>
    <section v-if="isDesktop && fx.rows?.length" class="result__rows">
      <h2 class="result__rows-title">ردیف‌های این سفارش</h2>
      <DeliveryRow v-for="r in fx.rows" :key="r.index" v-bind="r" />
    </section>
    <p v-if="board.note" class="result__note">{{ board.note }}</p>
  </main>
</template>

<style scoped>
.result {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 760px;
  box-sizing: border-box;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-8);
}
.result__card {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.result__auto {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-3);
}
.result__actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.result__rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.result__rows-title {
  margin: 0;
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.result__note {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
  text-align: center;
}

@media (min-width: 1200px) {
  .result {
    gap: var(--space-6);
    padding: 40px var(--space-8) 64px;
  }
  .result__card {
    gap: var(--space-5);
    padding: var(--space-8);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-card);
  }
  .result__actions {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }
}
</style>
