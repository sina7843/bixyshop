<!-- BIXY-05 mock payment gateway (no design board: DESIGN REVIEW NEEDED). Stands in for the bank page of a PSP that
     is not approved yet. The choice here only scripts the mock bank; the order moves after the server verifies. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { Button, KeyValueList, Notice } from '@/ds'
import { useScreen } from '@/fixtures'
import { errorMessage } from '@/lib/api'
import { formatToman } from '@/lib/format'
import { mockComplete, mockGateway, toman } from '@/lib/orders'
import { useShell } from '@/lib/shell'

const route = useRoute()
const router = useRouter()
const authority = computed(() => (typeof route.query.authority === 'string' ? route.query.authority : ''))
const { data, state, retry } = useScreen('mock-gateway', { load: () => mockGateway(authority.value) })
useShell(() => ({ tab: 2, footer: 'none' }))

const busy = ref('')
const error = ref('')
async function choose(outcome: string) {
  busy.value = outcome
  error.value = ''
  try {
    await router.replace((await mockComplete(authority.value, outcome)).redirect)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = ''
  }
}
const OUTCOMES = [
  { value: 'success', label: 'پرداخت موفق', variant: 'primary' },
  { value: 'failed', label: 'پرداخت ناموفق', variant: 'secondary' },
  { value: 'cancel', label: 'انصراف از پرداخت', variant: 'ghost' },
  { value: 'pending', label: 'در انتظار تأیید بانک', variant: 'ghost' },
  { value: 'unknown', label: 'بدون پاسخ درگاه', variant: 'ghost' },
  { value: 'payer_mismatch', label: 'پرداخت با کارت شخص دیگر', variant: 'ghost' },
] as const
</script>

<template>
  <main v-if="data" class="gw">
    <h1>درگاه پرداخت آزمایشی</h1>
    <Notice tone="warn" title="آزمایشی">این صفحه درگاه واقعی نیست و هیچ پولی جابه‌جا نمی‌شود. نتیجه را بعد از تأیید سرور می‌بینید.</Notice>
    <KeyValueList
      :items="[
        { label: 'مبلغ', value: `${formatToman(toman(data.amountIrr))} تومان` },
        { label: 'شماره پذیرنده', value: data.merchantRef, ltr: true },
      ]"
    />
    <p v-if="data.done" class="gw__err" role="alert">این پرداخت قبلاً انجام شده است.</p>
    <p v-if="error" class="gw__err" role="alert">{{ error }}</p>
    <div class="gw__actions">
      <Button v-for="o in OUTCOMES" :key="o.value" :variant="o.variant" size="lg" block :disabled="data.done || (!!busy && busy !== o.value)" :loading="busy === o.value" @click="choose(o.value)">{{ o.label }}</Button>
    </div>
  </main>
  <PageState v-else :state="state" @retry="retry" />
</template>

<style scoped>
.gw {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 520px;
  box-sizing: border-box;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-8);
}
.gw h1 {
  margin: 0;
  font-size: 22px;
  line-height: 34px;
  font-weight: 900;
}
.gw__actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.gw__err {
  margin: 0;
  color: var(--err);
  font-weight: 700;
}
</style>
