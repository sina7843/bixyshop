<script setup lang="ts">
// P05 payment result: success / failed / unknown / canceled, picked by ?status= (default success).
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import ScreenPending from '@/components/ScreenPending.vue'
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

type Status = 'success' | 'failed' | 'unknown' | 'canceled'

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
  cartCount: number
  user: string
  tab: number
  tabs?: TabBarItem[]
  autoCheck?: string
  mobile: Board
  desktop: Board
  rows?: { index: number; of: number; pkg: string; game: string; account: DeliveryAccountItem[]; payment: DeliveryPaymentStatus; fulfillment: DeliveryFulfillmentStatus; updated: string }[]
}

const route = useRoute()
const statuses: Status[] = ['success', 'failed', 'unknown', 'canceled']
const status = computed<Status>(() => statuses.find((s) => s === route.query.status) ?? 'success')

const fx = useScreenData<ResultData>(() => `s3-payment-result-${status.value}`)
const board = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))
const details = computed<KeyValueItem[]>(() =>
  (board.value?.details ?? []).map(({ amount, ...d }) => (amount == null ? d : { ...d, value: `${formatToman(amount)} تومان` })),
)

useShell(() => ({
  tab: fx.value?.tab ?? -1,
  tabs: fx.value?.tabs ?? null,
  cartCount: fx.value?.cartCount ?? null,
  user: fx.value?.user ?? null,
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
  <main v-if="fx && board" class="result">
    <h1 class="bx-sr">نتیجه پرداخت</h1>
    <section class="result__card">
      <ResultState :status="fx.status" :image="asset(fx.image)" :title="fx.title" :description="board.description" :details="details" />
      <div v-if="fx.autoCheck" class="result__auto">
        <Spinner :size="16" />
        <span>{{ fx.autoCheck }}</span>
      </div>
      <div class="result__actions">
        <template v-if="fx.status === 'success'">
          <Button variant="primary" size="lg" :block="!isDesktop" icon-end="arrow-left" :to="fx.orderId ? `/account/orders/${fx.orderId}` : '/account/orders'">پیگیری سفارش</Button>
          <Button variant="ghost" :size="isDesktop ? 'lg' : 'md'" :block="!isDesktop" to="/">بازگشت به خانه</Button>
        </template>
        <template v-else-if="fx.status === 'unknown'">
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
  <ScreenPending v-else />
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
