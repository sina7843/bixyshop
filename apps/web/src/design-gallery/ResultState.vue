<script setup lang="ts">
// Gallery content of design-system/components/ResultState/preview.html, rendered with the app's components.
import Button from '@/ds/Button.vue'
import ResultState from '@/ds/ResultState.vue'
import { asset } from '@/lib/assets'

const details = [
  { label: 'شماره سفارش', value: '#1042' },
  { label: 'مبلغ', value: '۱٬۲۷۸٬۲۴۰ تومان' },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <ResultState
        status="success"
        :image="asset('States/payment-success.png')"
        description="سفارش شما ثبت شد و ۲ ردیف آن در صف انجام است."
        :details="details"
      >
        <template #detail-value="{ item, index }">
          <bdi v-if="index === 0" class="bx-id">{{ item.value }}</bdi>
          <template v-else>{{ item.value }}</template>
        </template>
        <template #actions>
          <Button variant="primary">دیدن سفارش</Button>
          <Button variant="ghost">بازگشت به خانه</Button>
        </template>
      </ResultState>
      <ResultState
        status="unknown"
        :image="asset('States/payment-pending.png')"
        description="پاسخ درگاه هنوز نرسیده است. تا تأیید یا برگشت خودکار، دوباره پرداخت نکنید."
      >
        <template #actions>
          <Button variant="secondary" icon="refresh">بررسی دوباره</Button>
          <Button variant="ghost">پشتیبانی</Button>
        </template>
      </ResultState>
    </div>
  </div>
</template>
